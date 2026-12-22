"""Security and TwiML tests for JARVIS phone calling."""

import base64
import hashlib
import hmac
import xml.etree.ElementTree as ET

import pytest

pytest.importorskip("fastapi")
from openjarvis.server.api_routes import _twilio_signature_valid, _twiml_gather, _twiml_say


def test_twilio_signature_accepts_exact_url_and_sorted_params():
    url = "https://jarvis.example/twilio/jarvis/voice?session_id=abc"
    params = {"CallSid": "CA123", "From": "+15550001111"}
    token = "test-secret"
    material = url + "".join(key + params[key] for key in sorted(params))
    signature = base64.b64encode(hmac.new(token.encode(), material.encode(), hashlib.sha1).digest()).decode()
    assert _twilio_signature_valid(url, params, signature, token)
    assert not _twilio_signature_valid(url, {**params, "From": "+15550002222"}, signature, token)


def test_twiml_say_escapes_user_text():
    xml = _twiml_say("Reminder: <check> & go")
    root = ET.fromstring(xml)
    assert root.findtext("Say") == "Reminder: <check> & go"
    assert root.find("Hangup") is not None


def test_twiml_gather_contains_signed_action_target_and_speech_input():
    xml = _twiml_gather("Hello there", "https://jarvis.example/twilio/jarvis/turn?session_id=abc")
    root = ET.fromstring(xml)
    gather = root.find("Gather")
    assert gather is not None
    assert gather.attrib["input"] == "speech"
    assert gather.attrib["action"].endswith("session_id=abc")
    assert gather.findtext("Say") == "Hello there"
