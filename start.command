#!/bin/bash
cd "$(dirname "$0")"
open "http://localhost:8027" &
python3 server.py 8027
