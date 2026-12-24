#!/usr/bin/env python3
"""花游本地预览：启动静态服务器并打开浏览器。"""
import http.server
import os
import socketserver
import webbrowser

PORT = 8765


class Server(socketserver.TCPServer):
    allow_reuse_address = True


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=os.path.dirname(os.path.abspath(__file__)), **kwargs)

    def log_message(self, fmt, *args):
        pass


def main():
    httpd = None
    port = PORT
    for candidate in range(PORT, PORT + 10):
        try:
            httpd = Server(("127.0.0.1", candidate), Handler)
            port = candidate
            break
        except OSError:
            continue
    if httpd is None:
        raise SystemExit("8765-8774 端口都被占用，请先关闭其他服务")
    with httpd:
        url = f"http://127.0.0.1:{port}/index.html"
        print(f"花游已启动：{url}")
        print("按 Ctrl+C 停止")
        try:
            webbrowser.open(url)
        except Exception:
            pass
        httpd.serve_forever()


if __name__ == "__main__":
    main()
