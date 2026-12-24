#!/usr/bin/env python3
"""用 Chrome DevTools Protocol 驱动真实浏览器做交互验收。
运行前需在项目目录启动：python3 -m http.server 8765
"""
import base64
import json
import os
import socket
import struct
import subprocess
import sys
import tempfile
import time
import urllib.request
from urllib.parse import urlparse

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
URL = "http://127.0.0.1:8765/index.html?start=1"
PORT = 9333


class WS:
    def __init__(self, url):
        u = urlparse(url)
        self.sock = socket.create_connection((u.hostname, u.port), timeout=30)
        key = base64.b64encode(os.urandom(16)).decode()
        path = u.path + (("?" + u.query) if u.query else "")
        req = (
            f"GET {path} HTTP/1.1\r\nHost: {u.hostname}:{u.port}\r\n"
            "Upgrade: websocket\r\nConnection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(req.encode())
        resp = b""
        while b"\r\n\r\n" not in resp:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise RuntimeError("websocket handshake failed")
            resp += chunk
        head, self.buf = resp.split(b"\r\n\r\n", 1)
        if b"101" not in head.split(b"\r\n")[0]:
            raise RuntimeError("websocket not upgraded: " + head.decode(errors="replace"))

    def _read(self, n):
        while len(self.buf) < n:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise EOFError("socket closed")
            self.buf += chunk
        out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def send(self, obj):
        data = json.dumps(obj).encode()
        header = bytearray([0x81])
        n = len(data)
        mask = os.urandom(4)
        if n < 126:
            header.append(0x80 | n)
        elif n < 65536:
            header.append(0x80 | 126)
            header += struct.pack(">H", n)
        else:
            header.append(0x80 | 127)
            header += struct.pack(">Q", n)
        header += mask
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
        self.sock.sendall(header + masked)

    def recv(self):
        payload = b""
        opcode = None
        while True:
            b1, b2 = self._read(2)
            fin = b1 & 0x80
            op = b1 & 0x0F
            masked = b2 & 0x80
            ln = b2 & 0x7F
            if ln == 126:
                ln = struct.unpack(">H", self._read(2))[0]
            elif ln == 127:
                ln = struct.unpack(">Q", self._read(8))[0]
            mask = self._read(4) if masked else None
            data = self._read(ln)
            if mask:
                data = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
            if op == 0x9:  # ping
                self._pong(data)
                continue
            if op == 0x8:
                raise EOFError("websocket closed")
            if op == 0x0:
                payload += data
            else:
                opcode = op
                payload = data
            if fin:
                return payload

    def _pong(self, data):
        mask = os.urandom(4)
        header = bytearray([0x8A])
        header.append(0x80 | len(data))
        header += mask
        self.sock.sendall(header + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))


class CDP:
    def __init__(self, ws_url):
        self.ws = WS(ws_url)
        self.id = 0
        self.events = []

    def call(self, method, params=None):
        self.id += 1
        self.ws.send({"id": self.id, "method": method, "params": params or {}})
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get("id") == self.id:
                if "error" in msg:
                    raise RuntimeError(msg["error"])
                return msg.get("result", {})
            self.events.append(msg)

    def eval(self, expr):
        res = self.call("Runtime.evaluate", {
            "expression": expr, "returnByValue": True, "awaitPromise": True,
        })
        if "exceptionDetails" in res:
            raise RuntimeError(json.dumps(res["exceptionDetails"], ensure_ascii=False))
        return res.get("result", {}).get("value")

    def shot(self, path):
        data = self.call("Page.captureScreenshot", {"format": "png"})["data"]
        with open(path, "wb") as f:
            f.write(base64.b64decode(data))
        print("  📸", path)

    def close(self):
        try:
            self.ws.sock.close()
        except Exception:
            pass


def wait_for(fn, timeout=30, interval=0.2, label=""):
    end = time.time() + timeout
    last = None
    while time.time() < end:
        try:
            v = fn()
            if v:
                return v
        except Exception as e:
            last = e
        time.sleep(interval)
    raise TimeoutError(f"timeout waiting {label}: {last}")


def launch(url=URL):
    profile = tempfile.mkdtemp(prefix="flora-cdp-")
    args = [
        CHROME, "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-crashpad",
        "--hide-scrollbars", "--no-first-run", "--mute-audio",
        f"--user-data-dir={profile}", f"--remote-debugging-port={PORT}",
        "--window-size=1440,900", url,
    ]
    log = open("/tmp/flora_cdp_chrome.log", "wb")
    proc = subprocess.Popen(args, stdout=log, stderr=log)
    try:
        targets = wait_for(
            lambda: json.load(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json/list", timeout=2)),
            timeout=40, label="chrome devtools",
        )
        page = next(t for t in targets if t.get("type") == "page")
        return proc, page["webSocketDebuggerUrl"]
    except Exception:
        proc.kill()
        raise


def main():
    proc, ws_url = launch()
    cdp = CDP(ws_url)
    passed, failed = 0, 0

    def ok(cond, msg):
        nonlocal passed, failed
        if cond:
            passed += 1
            print("  ✓", msg)
        else:
            failed += 1
            print("  ✗", msg)

    try:
        cdp.call("Page.enable")
        cdp.call("Runtime.enable")
        wait_for(lambda: cdp.eval("!!(window.__flora && __flora.game)"), label="game boot")
        wait_for(lambda: cdp.eval("__flora.started === true"), label="game started")
        time.sleep(0.8)
        print("== 启动 ==")
        info = cdp.eval("({level:__flora.game.player.level, petals:__flora.game.player.petals.length, creatures:__flora.game.creatures.length, bosses:__flora.game.creatures.filter(c=>c.def.boss).length})")
        print("  state:", info)
        ok(info["level"] == 1 and info["petals"] == 4 and info["bosses"] == 5, "初始 1 级 / 4 花瓣 / 5 首领")
        ok(cdp.eval("document.getElementById('startOverlay').classList.contains('hidden')"), "开场遮罩已关闭")

        print("== 键盘移动 / 区域 ==")
        cdp.eval("__flora.game.player.invuln = 1e9")
        cdp.eval("window.dispatchEvent(new KeyboardEvent('keydown', {key:'w', code:'KeyW', bubbles:true}))")
        time.sleep(7.5)
        cdp.eval("window.dispatchEvent(new KeyboardEvent('keyup', {key:'w', code:'KeyW', bubbles:true}))")
        time.sleep(0.2)
        ok(cdp.eval("__flora.game.regionAt(__flora.game.player.x, __flora.game.player.y).id === 'meadow'"), "W 键可从村庄走进晨曦草原")
        ok(cdp.eval("__flora.game.canStand(__flora.game.player.x, __flora.game.player.y, __flora.game.player.r)"), "键盘移动后仍在可行走地面")
        cdp.eval("__flora.game.player.x = 3300; __flora.game.player.y = 4850; __flora.game.regionId = 'village';")

        print("== 面板 / 合成 ==")
        cdp.eval("__flora.togglePanel(true,'bag')")
        time.sleep(0.5)
        ok(cdp.eval("!document.getElementById('panel').classList.contains('hidden')"), "背包面板打开")
        cdp.shot("/tmp/flora_ui_bag.png")
        cdp.eval("__flora.setTab('combine')")
        time.sleep(0.3)
        cdp.shot("/tmp/flora_ui_combine_empty.png")
        cdp.eval("""(()=>{
          const g=__flora.game;
          for(let i=0;i<5;i++) g.grantPetal('p01', 2);
          g.rng=()=>0.1;
          __flora.refresh(); __flora.setTab('combine');
        })()""")
        time.sleep(0.4)
        ok(cdp.eval("document.querySelectorAll('button[data-combine]').length > 0"), "合成列表出现可合成档位")
        cdp.shot("/tmp/flora_ui_combine_ready.png")
        cdp.eval("""[...document.querySelectorAll('button[data-combine]')].find(b=>b.dataset.combine==='2').click()""")
        time.sleep(0.5)
        ok(cdp.eval("__flora.game.player.petals.concat(__flora.game.player.bag).some(p=>p.rarity===3 && p.id==='p01')"), "点击合成得到史诗尖刺")
        cdp.shot("/tmp/flora_ui_combine_done.png")
        cdp.eval("__flora.togglePanel(false)")
        time.sleep(0.3)

        print("== 装备交互 / 暂停 / 选槽 ==")
        cdp.eval("__flora.game.grantPetal('p02', 2)")
        cdp.eval("__flora.togglePanel(true,'bag')")
        time.sleep(0.4)
        t0 = cdp.eval("__flora.game.time")
        time.sleep(0.4)
        ok(cdp.eval("__flora.game.time") == t0, "打开面板时游戏暂停")
        equipped0 = cdp.eval("__flora.game.player.petals.length")
        ok(cdp.eval("__flora.selectedSlot") == 0, "默认选中第 1 槽")
        bag_uid = cdp.eval("Number(document.querySelector('.item[data-eq=\"0\"]').dataset.uid)")
        cdp.eval("document.querySelector('.item[data-eq=\"0\"]').click()")
        time.sleep(0.3)
        ok(cdp.eval("__flora.game.player.petals.length") == equipped0, "背包花瓣替换槽位，槽位数不变")
        ok(cdp.eval("__flora.game.player.petals[0].uid") == bag_uid, "替换进当前选中槽位")
        cdp.eval("document.querySelector('.item[data-eq=\"1\"][data-slot=\"0\"]').click()")
        time.sleep(0.3)
        ok(cdp.eval("__flora.game.player.petals.length") == equipped0 - 1, "再次点击已选中的装备可卸下")
        ok(cdp.eval("__flora.game.player.bag.length > 0"), "卸下后进入背包")
        cdp.eval("document.querySelector('.item[data-eq=\"0\"]').click()")
        time.sleep(0.3)
        ok(cdp.eval("__flora.game.player.petals.length") == equipped0, "点击背包花瓣可重新填槽")
        cdp.eval("document.querySelector('.item[data-eq=\"1\"][data-slot=\"2\"]').click()")
        time.sleep(0.3)
        ok(cdp.eval("__flora.selectedSlot") == 2, "点击装备槽可切换选中槽")
        cdp.eval("document.querySelector('[data-auto]').click()")
        time.sleep(0.3)
        ok(cdp.eval("__flora.game.player.petals.length <= __flora.game.player.slots"), "一键最强不超过槽位上限")
        cdp.eval("__flora.selectSlot(0)")
        cdp.eval("__flora.togglePanel(false)")
        time.sleep(0.3)

        print("== 战斗 / 掉落 / 拾取 ==")
        cdp.eval("""(()=>{
          const g=__flora.game;
          g.player.x=3300; g.player.y=3900; g.player.invuln=999;
          const c=g.spawnCreature('ant', g.player.x+32, g.player.y);
          c.speed=0; window.__testCreep=c;
        })()""")
        before = cdp.eval("__flora.game.player.petals.length + __flora.game.player.bag.length")
        time.sleep(3.6)
        ok(cdp.eval("!!window.__testCreep && __testCreep.dead"), "旋转花瓣击杀工蚁")
        after = cdp.eval("__flora.game.player.petals.length + __flora.game.player.bag.length")
        ok(after > before or cdp.eval("__flora.game.pickups.length > 0"), "击杀后产生掉落并被自动拾取")
        cdp.eval("""(()=>{
          const g=__flora.game; const pk=g.pickups.find(p=>!p.taken);
          if(pk){ g.player.x=pk.x; g.player.y=pk.y; }
        })()""")
        time.sleep(0.5)
        after2 = cdp.eval("__flora.game.player.petals.length + __flora.game.player.bag.length")
        ok(after2 > before, f"拾取使背包/装备增加（{before} → {after2}）")

        print("== 死亡 / 复活 ==")
        cdp.eval("""(()=>{
          const g=__flora.game;
          g.player.invuln=0; g.player.petals.forEach(p=>p.locked=false);
          g.player.hp=1; g.hurtPlayer(999, null);
        })()""")
        time.sleep(0.3)
        ok(cdp.eval("__flora.game.player.dead"), "玩家死亡")
        ok(cdp.eval("!document.getElementById('deathOverlay').classList.contains('hidden')"), "死亡遮罩显示")
        cdp.shot("/tmp/flora_ui_death.png")
        time.sleep(3.4)
        ok(cdp.eval("!__flora.game.player.dead"), "3s 后复活")
        print("  respawn hp:", cdp.eval("({hp:__flora.game.player.hp, max:__flora.game.player.maxHp, dead:__flora.game.player.dead, lvl:__flora.game.player.level, region:__flora.game.regionId})"))
        hp_ok = cdp.eval("Math.abs(__flora.game.player.hp - __flora.game.player.maxHp*0.5) <= 12")
        ok(hp_ok, "复活血量约 50%（安全区回血中）")
        ok(cdp.eval("document.getElementById('deathOverlay').classList.contains('hidden')"), "复活后遮罩隐藏")

        print("== 区域 / 首领 ==")
        cdp.eval("""(()=>{
          const g=__flora.game;
          g.player.x=1700; g.player.y=1400; g.player.invuln=999;
        })()""")
        time.sleep(1.2)
        ok(cdp.eval("__flora.game.regionAt(__flora.game.player.x,__flora.game.player.y).id === 'forest'"), "传送到幽暗森林")
        ok(cdp.eval("!document.getElementById('bossBar').classList.contains('hidden')"), "首领血条出现")
        cdp.shot("/tmp/flora_ui_forest.png")

        print("== 花迹旅程 / 世界事件 ==")
        cdp.eval("""(()=>{
          const g=__flora.game;
          g.player.x=3300; g.player.y=3900; g.player.invuln=999;
          __flora.togglePanel(false);
          __flora.triggerEvent('storm','meadow');
        })()""")
        time.sleep(1.3)
        ok(cdp.eval("!document.getElementById('worldEvent').classList.contains('hidden')"), "花瓣风暴横幅显示")
        ok("花瓣风暴" in cdp.eval("document.getElementById('eventName').textContent"), "事件横幅显示花瓣风暴")
        ok(cdp.eval("__flora.game.eventState.storm && __flora.game.eventState.storm.drops > 0"), "风暴持续落下花瓣")
        cdp.shot("/tmp/flora_ui_storm.png")
        cdp.eval("__flora.game.endStorm()")
        cdp.eval("__flora.triggerEvent('migration','meadow'); 0")
        time.sleep(0.35)
        ok(cdp.eval("__flora.game.swarm.length === 7"), "迁徙蜂群生成 7 只")
        ok("迁徙蜂群" in cdp.eval("document.getElementById('eventName').textContent"), "事件横幅切换为迁徙蜂群")
        cdp.shot("/tmp/flora_ui_swarm.png")
        cdp.eval("__flora.game.endMigration(); __flora.triggerEvent('rainbow'); 0")
        time.sleep(0.2)
        ok(cdp.eval("__flora.game.creatures.some(c=>c.rainbow)"), "彩虹瓢虫生成")
        cdp.eval("document.getElementById('journeyCard').click()")
        time.sleep(0.3)
        ok(cdp.eval("!document.getElementById('panel').classList.contains('hidden') && document.querySelector('.tab.active').dataset.tab === 'journey'"), "点击旅程卡打开旅程手账")
        ok("花迹旅程" in cdp.eval("document.getElementById('panelBody').textContent"), "旅程手账渲染里程碑与统计")
        cdp.shot("/tmp/flora_ui_journey.png")
        cdp.eval("__flora.togglePanel(false)")
        time.sleep(0.2)

        print("== 存档往返 ==")
        cdp.eval("""(()=>{
          const g=__flora.game;
          g.player.level=8; g.player.slots=5; g.player.exp=123;
          g.player.x=3300; g.player.y=4850;
          g.projectiles=[]; g.hazards=[]; g.swarm=[]; g.creatures=[]; g.pickups=[];
          g.recalc(); g.grantPetal('p15', 3); __flora.save();
        })()""")
        time.sleep(0.5)
        cdp.call("Page.reload")
        time.sleep(1.0)
        wait_for(lambda: cdp.eval("!!(window.__flora && __flora.game)"), label="reload boot")
        wait_for(lambda: cdp.eval("__flora.started === true"), label="reload start")
        time.sleep(0.4)
        ok(cdp.eval("__flora.game.player.level === 8"), "刷新后等级恢复")
        print("  exp after reload:", cdp.eval("({exp:__flora.game.player.exp, level:__flora.game.player.level, need:__flora.game.player.expNeed})"))
        ok(cdp.eval("Math.abs(__flora.game.player.exp - 123) < 0.001"), "刷新后经验恢复")
        ok(cdp.eval("__flora.game.player.petals.concat(__flora.game.player.bag).some(p=>p.id==='p15' && p.rarity===3)"), "刷新后花瓣恢复")

        print("== 重置存档 ==")
        cdp.eval("window.confirm = () => true; document.getElementById('btnReset').click(); 0")
        time.sleep(0.9)
        wait_for(lambda: cdp.eval("!!(window.__flora && __flora.game)"), label="reset boot")
        wait_for(lambda: cdp.eval("__flora.started === true"), label="reset start")
        time.sleep(0.3)
        ok(cdp.eval("__flora.game.player.level === 1"), "重置后等级回到 1（beforeunload 不会写回旧档）")
        ok(cdp.eval("!__flora.game.player.petals.concat(__flora.game.player.bag).some(p=>p.id==='p15')"), "重置后旧花瓣不再存在")

        errs = cdp.eval("document.getElementById('errlog')?.textContent || ''")
        ok(not errs.strip(), "页面无 JS 报错" + ("" if not errs else "：" + errs[:200]))
    finally:
        cdp.close()
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()

    print(f"\n结果：{passed} 通过，{failed} 失败")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
