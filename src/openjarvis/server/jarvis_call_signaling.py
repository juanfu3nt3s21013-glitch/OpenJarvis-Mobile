"""Authenticated, in-memory signaling for peer-to-peer JARVIS voice calls.

Audio never passes through this server. It only relays WebRTC offer/answer/ICE
messages between two authenticated clients. One server process is required.
"""
from __future__ import annotations

import asyncio
import json
import re
from typing import Dict, List

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

router = APIRouter(tags=["jarvis-calls"])
_rooms: Dict[str, List[WebSocket]] = {}
_lock = asyncio.Lock()
_ROOM_RE = re.compile(r"^[A-Z0-9]{8}$")


@router.websocket("/v1/jarvis/call-signal")
async def jarvis_call_signal(websocket: WebSocket):
    from openjarvis.server.auth_middleware import authenticate_websocket

    expected_key = getattr(websocket.app.state, "api_key", "")
    authorized, subprotocol = authenticate_websocket(websocket, expected_key)
    if not authorized:
        await websocket.close(code=1008)
        return
    await websocket.accept(subprotocol=subprotocol)
    room = ""
    role = ""
    try:
        first = await asyncio.wait_for(websocket.receive_text(), timeout=15)
        data = json.loads(first)
        if not isinstance(data, dict):
            await websocket.close(code=1008)
            return
        action = data.get("type")
        room = str(data.get("room", "")).upper()
        if action not in {"create", "join"} or not _ROOM_RE.fullmatch(room):
            await websocket.send_json({"type": "error", "detail": "Use a valid 8-character call code."})
            await websocket.close(code=1008)
            return
        role = action
        async with _lock:
            peers = _rooms.get(room)
            if action == "create":
                if peers:
                    await websocket.send_json({"type": "error", "detail": "That call code is already in use. Create another."})
                    await websocket.close(code=1008)
                    return
                _rooms[room] = [websocket]
                await websocket.send_json({"type": "created", "room": room})
            else:
                if not peers or len(peers) != 1:
                    await websocket.send_json({"type": "error", "detail": "Call not found or already full. Ask the caller for a fresh code."})
                    await websocket.close(code=1008)
                    return
                peers.append(websocket)
                await websocket.send_json({"type": "incoming", "room": room})
                await peers[0].send_json({"type": "peer_joined"})

        while True:
            raw = await websocket.receive_text()
            try:
                message = json.loads(raw)
            except (json.JSONDecodeError, ValueError):
                continue
            if not isinstance(message, dict):
                continue
            kind = message.get("type")
            if kind not in {"accept", "reject", "offer", "answer", "ice", "hangup"}:
                continue
            if kind in {"offer", "answer", "ice"} and len(raw) > 100_000:
                await websocket.send_json({"type": "error", "detail": "Signaling message too large."})
                continue
            async with _lock:
                peers = list(_rooms.get(room, []))
            for peer in peers:
                if peer is not websocket:
                    try:
                        await peer.send_text(raw)
                    except Exception:
                        pass
    except (WebSocketDisconnect, asyncio.TimeoutError, json.JSONDecodeError):
        pass
    finally:
        if room:
            async with _lock:
                peers = _rooms.get(room, [])
                if websocket in peers:
                    peers.remove(websocket)
                for peer in list(peers):
                    try:
                        await peer.send_json({"type": "peer_left"})
                    except Exception:
                        pass
                if not peers:
                    _rooms.pop(room, None)
