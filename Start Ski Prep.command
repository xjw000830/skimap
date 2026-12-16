#!/bin/bash
# Double-click this file to start the page. Close the Terminal window to stop it.
cd "$(dirname "$0")"
( sleep 1.5; open "http://localhost:8765" ) &
python3 server.py 8765
