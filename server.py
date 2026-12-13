#!/usr/bin/env python3
"""
Local HTTP Server cho Ứng dụng Điều phối Lịch triển khai Kế hoạch Đào tạo Agribank 2027.
Chạy: python3 server.py [port]
"""
import http.server
import socketserver
import os
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8027
ROOT_DIR = os.path.dirname(os.path.abspath(__file__))

class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT_DIR, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def log_message(self, format, *args):
        sys.stdout.write(f"[Agribank-2027] {self.address_string()} - {format % args}\n")
        sys.stdout.flush()

class ReusableTCPServer(socketserver.TCPServer):
    allow_reuse_address = True

if __name__ == "__main__":
    with ReusableTCPServer(("127.0.0.1", PORT), NoCacheHandler) as httpd:
        url = f"http://localhost:{PORT}"
        print("=" * 68)
        print("  AGRIBANK — HỆ THỐNG ĐIỀU PHỐI LỊCH TRIỂN KHAI KẾ HOẠCH 2027")
        print(f"  Server đang chạy tại: {url}")
        print("  Nhấn Ctrl+C để dừng server.")
        print("=" * 68)
        sys.stdout.flush()
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nĐã dừng server.")
