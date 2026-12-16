// SPDX-License-Identifier: GPL-2.0-or-later
import QtQuick
import QtQuick.Layouts
import QtQuick.Controls as QQC
import org.kde.kirigami as K
import org.kde.plasma.components as PC
import org.kde.plasma.workspace.dbus as Bus

FocusScope {
    id: panel
    property var field
    property bool overview: false
    property bool webAlternative:false
    property bool defaultAsk: false
    property bool hint: false
    property bool chatting: false
    property bool expanded: false
    property bool ready: false
    property string anchor: ""
    property int preferred: 360
    property string problem: ""
    readonly property int pad: K.Units.largeSpacing
    readonly property int unit: K.Units.gridUnit
    implicitHeight: !visible ? 0 : chatting ? Math.min(Screen.height*(expanded ? 0.81 : 0.68),expanded?49*unit:Math.max(15*unit,Math.min(preferred,37*unit))) : unit*2+pad
    visible: chatting || hint
    z: 50
    signal handoff()

    function service(op, text, callback) {
        const call=Bus.SessionBus.asyncCall({service:"io.github.miso.KRunner",path:"/Miso",
            iface:"io.github.miso.KRunner",member:"Request",arguments:[String(op),String(text)]})
        function finish() {
            callback(call.isError ? JSON.stringify({notice:"Bun could not reach Hermes."}) : String(call.value))
        }
        if(call.isFinished) finish()
        else call.finished.connect(finish)
    }
    function checkHandoff() {
        if(overview || chatting)return
        service("handoffPending","",raw=>{
            if(JSON.parse(raw).pending && !chatting && field && field.text.startsWith("??"))open(field.text)
        })
    }
    function open(input) {
        if(chatting || !field)return
        const msg=input.trim()
        field.text=""
        anchor=/^\?\? (?:[a-f0-9]{32}|reply-\d+)-part-\d+$/.test(msg)?msg.slice(3):""
        const op=anchor?"state":msg==="/new" ? "new" : ["","??","/resume","/history"].includes(msg) ? "state" : "ask"
        if (overview) {
            service("handoff",JSON.stringify({op:op,text:msg}),raw=>{
                if(JSON.parse(raw).ok)handoff()
            })
            return
        }
        problem=""
        chatting=true
        if(op==="state")ready=true
        else service(op,msg,raw=>{
            if(!chatting)return
            const response=JSON.parse(raw)
            if(response.notice)problem=response.notice
            ready=true
            if(web.item)web.item.focusChat()
        })
    }
    function leave() {
        chatting=false
        if(field)field.forceActiveFocus()
    }
    onChattingChanged: if(!chatting){ready=false;expanded=false;problem="";preferred=360;if(!overview)service("discard","null",()=>{})}
    Keys.onEscapePressed: leave()
    Loader {
        id:web
        anchors.fill:parent
        active: panel.chatting && panel.ready && !panel.overview
        asynchronous:true
        source: active?"Inline.qml":""
        visible: panel.ready && !!item && item.loaded
        focus:visible
        onVisibleChanged: if(visible && item)item.focusChat()
    }
    PC.Label {
        anchors.centerIn:parent
        visible:panel.chatting && !web.visible
        text:web.status===Loader.Error || web.item?.failed ? "Bun could not load. Press Esc to return." : "Opening Bun…"
    }
    Rectangle {
        anchors.fill: parent
        visible: panel.overview
        radius: K.Units.cornerRadius*1.5
        color: K.Theme.backgroundColor
        border.color: K.Theme.alternateBackgroundColor
        MouseArea { anchors.fill: parent; onPressed: (mouse)=>mouse.accepted=true }
    }
    PC.ItemDelegate {
        anchors.fill:parent
        visible: !panel.chatting
        highlighted: panel.defaultAsk
        focusPolicy: Qt.NoFocus
        onClicked: panel.open(panel.field.text.replace(/^\?\s+/,""))
        contentItem: RowLayout {
            spacing: panel.pad
            K.Avatar { name:"Bun"; source:Qt.resolvedUrl("Bun.jpeg"); sourceSize:Qt.size(96,96); Layout.preferredWidth:panel.unit*1.65;Layout.preferredHeight:panel.unit*1.65 }
            PC.Label { Layout.fillWidth:true; text:panel.field?.text.trim()==="/new" ? "New Bun chat" : ["??","/resume","/history"].includes(panel.field?.text.trim()) ? "Resume Bun" : "Ask Bun"; font.weight:Font.DemiBold }
            PC.Label { visible:panel.webAlternative; text:"Ctrl+Enter for Google"; opacity:0.75; font:K.Theme.smallFont }
            Rectangle {
                implicitWidth: shortcut.implicitWidth+panel.pad*1.5
                implicitHeight: shortcut.implicitHeight+K.Units.smallSpacing
                color:"transparent"
                radius:K.Units.cornerRadius
                border.color:Qt.alpha(K.Theme.textColor,0.24)
                PC.Label { id:shortcut; anchors.centerIn:parent; text:"Alt+Enter"; font:K.Theme.smallFont }
            }
        }
    }

}
