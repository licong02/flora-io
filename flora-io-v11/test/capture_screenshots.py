#!/usr/bin/env python3
"""为 README 生成最新的 1440×900 桌面截图与 390×844 移动端截图。

前置：在项目目录运行 python3 -m http.server 8765 --bind 127.0.0.1
运行：python3 test/capture_screenshots.py
"""
import base64
import os
import sys
import time

sys.path.insert(0, os.path.dirname(__file__))
from browser_test import CDP, launch, wait_for  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "screenshots")
BASE = "http://127.0.0.1:8765/index.html"


def main():
    os.makedirs(SHOTS, exist_ok=True)
    proc, ws_url = launch(BASE)
    cdp = CDP(ws_url)
    errors = []

    def ev(js):
        return cdp.eval(js)

    def shot(name, quality=90):
        data = cdp.call("Page.captureScreenshot", {"format": "jpeg", "quality": quality})["data"]
        path = os.path.join(SHOTS, name)
        with open(path, "wb") as f:
            f.write(base64.b64decode(data))
        print("  📸", name)

    try:
        cdp.call("Page.enable")
        cdp.call("Runtime.enable")
        cdp.call("Emulation.setDeviceMetricsOverride", {
            "width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False,
        })
        cdp.call("Page.reload")
        wait_for(lambda: ev("!!(window.__flora && __flora.game)"), label="boot")
        time.sleep(1.2)
        shot("start.jpg")

        ev("__flora.startGame(); 0")
        time.sleep(0.9)
        shot("village.jpg")

        # 在晨曦草原取景：镜头自然跟到花灵位置，保留少量刚击杀/掉落的花瓣。
        ev("""(()=>{
          const g=__flora.game;
          g.player.x=3300; g.player.y=3900; g.player.invuln=999;
        })()""")
        time.sleep(2.1)
        shot("meadow.jpg")

        # 给背包与合成页准备一组有层次的花瓣。
        ev("""(()=>{
          const g=__flora.game;
          for (const [id, r] of [['p03',2],['p04',1],['p06',2],['p08',3],['p21',2],
                                  ['p36',2],['p15',3],['p28',1],['p09',2],['p29',2]]) {
            g.grantPetal(id, r);
          }
        })()""")
        time.sleep(3.4)
        ev("__flora.togglePanel(true, 'bag')")
        time.sleep(0.45)
        shot("bag.jpg")

        ev("""(()=>{
          const g=__flora.game;
          for (let i=0;i<5;i++) g.player.bag.push(g.makePetal('p01', 2));
          __flora.setTab('combine');
        })()""")
        time.sleep(0.45)
        shot("combine.jpg")
        # 让合成提示自然淡出，避免挡住接下来的旅程/事件画面。
        time.sleep(3.2)

        # 一张走得更远的旅程手账，展示足迹、首领、统计的完整层次。
        ev("""(()=>{
          const g=__flora.game, s=g.stats;
          Object.assign(s, {kills:37, petalsCollected:28, combineSuccess:2, worldEvents:3, maxRarity:4});
          s.visited.meadow=true; s.visited.forest=true; s.visited.wetland=true;
          s.visited.desert=true; s.visited.core=true;
          s.bossKills.queenbee=1;
          g.player.level=12; g.player.slots=6; g.player.exp=300;
          g.recalc(); g.autoEquipBest(); __flora.refresh(); __flora.setTab('journey');
        })()""")
        time.sleep(0.45)
        shot("journey.jpg")
        ev("__flora.togglePanel(false)")
        time.sleep(0.25)

        # 世界事件：花瓣风暴与迁徙蜂群。
        ev("__flora.triggerEvent('storm', 'meadow'); 0")
        time.sleep(1.25)
        shot("storm.jpg")

        ev("__flora.game.endStorm(); __flora.triggerEvent('migration', 'meadow'); 0")
        time.sleep(0.1)
        ev("""(()=>{
          const g=__flora.game;
          g.player.x=3300; g.player.y=3800;
          g.swarm.forEach((s,i)=>{
            s.x=3150+(i%4)*68; s.y=3640+Math.floor(i/4)*62;
            s.angle=0; s.baseAngle=0;
          });
        })()""")
        time.sleep(0.28)
        shot("swarm.jpg")
        ev("__flora.game.endMigration(); 0")

        errors = ev("document.getElementById('errlog')?.textContent || ''").strip()
    finally:
        cdp.close()
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()

    mobile_errors = capture_mobile()
    if mobile_errors:
        errors = (errors + "\n" + mobile_errors).strip()
    if errors:
        print("BROWSER ERRORS:", errors)
        return 1
    print("截图完成，无 JavaScript 报错。")
    return 0


def capture_mobile():
    """用全新浏览器配置取景，避免桌面演示存档跟随 localStorage 进入移动端。"""
    proc, ws_url = launch(BASE + "?start=1")
    cdp = CDP(ws_url)
    try:
        cdp.call("Page.enable")
        cdp.call("Runtime.enable")
        cdp.call("Emulation.setDeviceMetricsOverride", {
            "width": 390, "height": 844, "deviceScaleFactor": 2, "mobile": True,
        })
        cdp.call("Page.reload")
        wait_for(lambda: cdp.eval("!!(window.__flora && __flora.game)"), label="mobile boot")
        wait_for(lambda: cdp.eval("__flora.started === true"), label="mobile start")
        time.sleep(1.0)
        data = cdp.call("Page.captureScreenshot", {"format": "jpeg", "quality": 88})["data"]
        with open(os.path.join(SHOTS, "mobile.jpg"), "wb") as f:
            f.write(base64.b64decode(data))
        print("  📸 mobile.jpg")
        return cdp.eval("document.getElementById('errlog')?.textContent || ''").strip()
    finally:
        cdp.close()
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()


if __name__ == "__main__":
    sys.exit(main())
