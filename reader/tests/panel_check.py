"""Replay KRunner paste timing in an offscreen Qt window with a fake service."""
import json
import os
from pathlib import Path
import shutil
import tempfile
from unittest.mock import patch

from PySide6.QtCore import Qt, QUrl
from PySide6.QtGui import QGuiApplication
from PySide6.QtQml import QQmlApplicationEngine
from PySide6.QtQuick import QQuickItem
from PySide6.QtTest import QTest

ROOT = Path(__file__).resolve().parents[2] / "miso"
PANEL = """
import QtQuick
import QtQuick.Controls as QQC
Window {
    width: 800; height: 600; visible: true
    QQC.TextField { id: query; objectName: "query"; width: 500 }
    MisoPanel {
        id: chat; objectName: "chat"; field: query; y: 60; width: 740; height: 500
        property var completions: []
        property int sent: 0
        property string message
        function service(op, data, done) {
            if (op === "pasteImage") completions.push(done)
            else if (op === "askRich") {
                sent++
                message = data
                done(JSON.stringify({turns: []}))
            } else done("{}")
        }
        function complete(raw: string) { completions.shift()(raw) }
    }
}
"""


def exercise(window):
    field = window.findChild(QQuickItem, "query")
    panel = window.findChild(QQuickItem, "chat")
    paste = json.dumps({"id": "fixture", "preview": "data not needed"})

    def begin(prompt):
        panel.leave()
        field.setProperty("text", prompt)
        field.forceActiveFocus()
        panel.pasteImage()
        assert panel.property("pasting")

    def enter():
        QTest.keyClick(window, Qt.Key_Return, Qt.AltModifier)

    begin("Explain this")
    enter()
    enter()
    assert not panel.property("sent")
    panel.complete(paste)
    assert panel.property("sent") == 1
    assert json.loads(panel.property("message")) == {"text": "Explain this", "images": ["fixture"]}

    begin("Preserve this question")
    enter()
    panel.complete(json.dumps({"notice": "Unsupported image"}))
    assert field.property("text") == "Preserve this question" and panel.property("problem")
    assert not panel.property("chatting")

    begin("Before editing")
    enter()
    field.setProperty("text", "After editing")
    panel.complete(paste)
    assert panel.property("draftText") == "After editing"
    assert panel.property("sent") == 1

    begin("Escaped")
    enter()
    QTest.keyClick(window, Qt.Key_Escape)
    panel.complete(paste)
    assert not panel.property("chatting") and not panel.property("pasting")
    assert panel.property("sent") == 1

    begin("Cancelled")
    enter()
    window.hide()
    QTest.qWait(10)
    window.show()
    begin("New draft")
    panel.complete(paste)
    assert panel.property("pasting") and not panel.property("chatting")
    panel.complete(paste)
    assert panel.property("draftText") == "New draft"
    assert panel.property("sent") == 1

    for command in ("/new", "/stop", "/copy", "/history", "/resume"):
        begin(command)
        enter()
        panel.complete(paste)
        assert panel.property("submitOnReady") and panel.property("draftText") == command
        assert panel.property("sent") == 1
    print("Early paste, repeated Enter, edited and cancelled drafts, failure and slash commands passed")


with tempfile.TemporaryDirectory() as home, patch.dict(os.environ, {
    "HOME": home, "XDG_CONFIG_HOME": home, "XDG_DATA_HOME": home, "XDG_CACHE_HOME": home,
    "XDG_RUNTIME_DIR": home, "DBUS_SESSION_BUS_ADDRESS": "unix:path=" + home + "/no-bus",
    "QT_QPA_PLATFORM": "offscreen", "QT_QUICK_BACKEND": "software",
}):
    folder = Path(home)
    shutil.copy(ROOT / "MisoPanel.qml", folder)
    shutil.copy(ROOT / "default-avatar.jpg", folder / "Bun.jpeg")
    (folder / "Inline.qml").write_text(
        "import QtQuick\nItem {property bool loaded:false; property bool failed:false; function focusChat(){} }"
    )
    (folder / "Test.qml").write_text(PANEL)
    app = QGuiApplication([])
    engine = QQmlApplicationEngine()
    engine.load(QUrl.fromLocalFile(str(folder / "Test.qml")))
    window = engine.rootObjects()[0]
    QTest.qWait(80)
    exercise(window)
    window.close()
    QTest.qWait(10)
