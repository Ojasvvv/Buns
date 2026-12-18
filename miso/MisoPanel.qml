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
    property int generation: 0
    property string anchor: ""
    property string draftPreview: ""
    property var earlySend: null
    property bool submitOnReady: false
    property var queuedPaste: null
    readonly property color paper: K.Theme.backgroundColor.hslLightness<0.5 ? "#191715" : "#fffaf1"
    property string draftImage: ""
    property string draftText: ""
    property bool pasting: false
    property string voiceToken: ""
    property bool transcribing: false
    property string pendingSpeech: ""
    readonly property bool listening: voiceToken !== ""
    property string problem: ""
    property bool collecting: false
    readonly property bool quickVisible: !overview && !chatting && !listening
    readonly property int rowHeight: unit*2+pad
    readonly property bool askVisible: !chatting && !listening && (hint || !!problem || pasting)
    readonly property int pad: K.Units.largeSpacing
    readonly property int unit: K.Units.gridUnit
    implicitHeight: !visible ? 0 : chatting ? Math.min(Screen.height*(expanded ? 0.81 : 0.68),expanded?49*unit:37*unit) : rowHeight*((quickVisible?1:0)+(askVisible||listening?1:0))
    visible: chatting || askVisible || listening || quickVisible
    z: 50
    signal handoff()

    function service(op, text, callback) {
        const call=Bus.SessionBus.asyncCall({service:"io.github.miso.KRunner",path:"/Miso",
            iface:"io.github.miso.KRunner",member:op==="nextState"?"NextState":(op==="selection" || op==="screen")?"QuickAsk":"Request",arguments:[String(op),String(text)]})
        function finish() {
            callback(call.isError ? JSON.stringify({notice:"Bun could not reach Hermes."}) : String(call.value))
        }
        if(call.isFinished) finish()
        else call.finished.connect(finish)
    }
    function askAbout(kind) {
        if(!quickVisible || collecting || pasting || !field)return
        const screen=kind==="screen"
        const win=panel.Window.window
        collecting=true
        problem=""
        pasteNotice.stop()
        if(screen)win.visible=false
        service(kind,"",raw=>{
            const result=JSON.parse(raw)
            if(screen && !win.visible)win.visible=true
            if(!win.visible || chatting || listening){collecting=false;return}
            if(result.notice){
                collecting=false
                problem=result.notice
                pasteNotice.restart()
                field.forceActiveFocus()
                return
            }
            service("askRich",JSON.stringify(result),reply=>{
                collecting=false
                if(!win.visible || chatting || listening)return
                const response=JSON.parse(reply)
                if(response.notice){
                    problem=response.notice
                    pasteNotice.restart()
                    return
                }
                open("??")
            })
        })
    }
    function queuePaste() {
        if(!pasting || !field)return false
        queuedPaste=field.text
        return true
    }
    function cancelPaste() {
        if(!pasting)return
        generation++
        queuedPaste=null
        pasting=false
        service("discard","null",()=>{})
    }
    function submitDraft() {
        if(earlySend || submitOnReady || !draftImage)return
        startupInput.readOnly=true
        const text=draftText.trim()
        // Let the reader interpret slash commands, even during a cold start.
        if(text.startsWith("/")){submitOnReady=true;return}
        const payload={text:text || "Describe the attached images.", images:[draftImage]}
        earlySend=new Promise(resolve=>service("askRich",JSON.stringify(payload),resolve))
    }
    function pasteImage() {
        if (overview || chatting || pasting || collecting || !field)return
        const current=generation
        queuedPaste=null
        pasting=true
        service("pasteImage","null",raw=>{
            if(current!==generation)return
            if(chatting || !field || !panel.Window.window?.visible){cancelPaste();return}
            const send=queuedPaste===field.text
            queuedPaste=null
            const result=JSON.parse(raw)
            if(!result.id){
                pasting=false
                problem=result.notice || "Copy an image first."
                pasteNotice.restart()
                return
            }
            draftPreview=result.preview||""
            draftImage=result.id
            draftText=field.text.replace(/^\?\s+/,"")
            earlySend=null
            startupInput.text=draftText
            open("??")
            if(send)submitDraft()
            startupInput.forceActiveFocus()
            startupInput.cursorPosition=startupInput.length
            pasting=false
        })
    }
    Timer { id:pasteNotice; interval:3000; onTriggered:if(!panel.chatting)panel.problem="" }
    function interceptPaste(event) {
        if(chatting || overview || !field)return
        if(pasting && event.key===Qt.Key_Escape){
            cancelPaste()
            event.accepted=true
            return
        }
        if(pasting && (event.key===Qt.Key_Return || event.key===Qt.Key_Enter)){
            event.accepted=queuePaste()
            return
        }
        if(event.key!==Qt.Key_V)return
        const mods=event.modifiers
        if(listening && (mods & Qt.ControlModifier)){event.accepted=true;return}
        if(mods===(Qt.ControlModifier|Qt.ShiftModifier) || (mods===Qt.ControlModifier && !field.canPaste)){
            event.accepted=true
            pasteImage()
        }
    }
    property var pasteField:null
    function watchField() {
        if(pasteField)pasteField.Keys.pressed.disconnect(interceptPaste)
        pasteField=overview?null:field
        if(pasteField)pasteField.Keys.pressed.connect(interceptPaste)
    }
    onFieldChanged: Qt.callLater(watchField)
    Component.onDestruction: if(pasteField)pasteField.Keys.pressed.disconnect(interceptPaste)
    function endVoice() {
        const token=voiceToken
        voiceToken=""
        pendingSpeech=""
        transcribing=false
        voiceTimeout.stop()
        spaceReleased.stop()
        retryVoice.stop()
        if(token)service("cancelVoice",token,()=>{})
    }
    function failVoice(message) {
        endVoice()
        problem=message
        pasteNotice.restart()
        if(field)field.forceActiveFocus()
    }
    function finishRecording() {
        if(!listening || transcribing)return
        transcribing=true
        voiceTimeout.interval=27000
        voiceTimeout.restart()
        service("voiceRelease",voiceToken,()=>{})
    }
    function sendSpeech() {
        if(!listening || !pendingSpeech || spaceReleased.running)return
        const text=pendingSpeech
        endVoice()
        if(panel.Window.window?.visible)open(text,true)
    }
    // A release can be consumed by KWin. Repeats extend this short hold without
    // depending on a final Space event reaching the newly focused field.
    Timer { id:spaceReleased; interval:100; onTriggered:Qt.callLater(panel.sendSpeech) }
    function receiveVoice() {
        const token=voiceToken
        if(!token || pendingSpeech)return
        service("voiceResult",token,raw=>{
            if(voiceToken!==token)return
            const result=JSON.parse(raw)
            if(result.cancelled){
                endVoice()
                if(field)field.forceActiveFocus()
                return
            }
            if(result.waiting){
                if(result.transcribing)finishRecording()
                retryVoice.restart()
                return
            }
            if(!result.text){failVoice(result.error || "Voice session ended. Try again.");return}
            pendingSpeech=result.text
            sendSpeech()
        })
    }
    Timer { id:retryVoice; interval:panel.transcribing ? 75 : 150; onTriggered:panel.receiveVoice() }
    Timer {
        id:voiceTimeout
        onTriggered:panel.failVoice("Handy didn’t return a transcript. Try again.")
    }
    Connections {
        target:panel.Window.window
        function onVisibleChanged(){
            if(!panel.Window.window?.visible){
                panel.endVoice()
                panel.cancelPaste()
            }
        }
    }
    function checkHandoff() {
        if(overview || !field)return
        if(/^\?\? [a-f0-9]{32}$/.test(field.text)){
            const token=field.text.slice(3)
            service("claimVoice",token,raw=>{
                if(!JSON.parse(raw).ok || !field || field.text!=="?? "+token)return
                cancelPaste()
                chatting=false
                field.text=""
                problem=""
                voiceToken=token
                voiceTimeout.interval=90000
                retryVoice.restart()
                voiceTimeout.restart()
                Qt.callLater(()=>{if(listening)voiceTarget.forceActiveFocus()})
            })
            return
        }
        if(chatting)return
        service("handoffPending","",raw=>{
            if(JSON.parse(raw).pending && !chatting && field && field.text.startsWith("??"))open(field.text)
        })
    }
    function open(input, spoken=false) {
        if(chatting || !field)return
        const msg=input.trim()
        anchor=/^\?\? (?:[a-f0-9]{32}|reply-\d+)-part-\d+$/.test(msg)?msg.slice(3):""
        const op=spoken?"ask":anchor?"state":msg==="/new" ? "new" : ["","??","/resume","/history"].includes(msg) ? "state" : "ask"
        if (overview) {
            service("handoff",JSON.stringify({op:op,text:msg}),raw=>{
                const response=JSON.parse(raw)
                if(response.ok){
                    if(field && field.text===input)field.text=""
                    handoff()
                } else {
                    problem=response.notice || "Could not open Bun."
                    pasteNotice.restart()
                }
            })
            return
        }
        field.text=""
        problem=""
        chatting=true
        const current=generation
        if(op==="state")ready=true
        else service(op,msg,raw=>{
            if(!chatting || current!==generation)return
            const response=JSON.parse(raw)
            if(response.notice){
                problem=response.notice
                if(op==="ask")draftText=msg
            }
            ready=true
        })
    }
    function leave() {
        chatting=false
        if(field)field.forceActiveFocus()
    }
    onChattingChanged: if(!chatting){generation++;earlySend=null;submitOnReady=false;ready=false;expanded=false;problem="";draftImage="";draftPreview="";draftText="";if(!overview)service("discard","null",()=>{})}
    Keys.onEscapePressed: leave()
    Loader {
        id:web
        anchors.fill:parent
        active: !panel.overview
        asynchronous:true
        source: active?"Inline.qml":""
        visible: panel.chatting && panel.ready && !!item
        focus:visible && item.loaded
        onFocusChanged: if(focus && item)item.focusChat()
    }
    Rectangle {
        anchors.fill: parent
        visible: panel.chatting && !!panel.draftPreview && !web.item?.loaded && !web.item?.failed && web.status!==Loader.Error
        color: panel.paper
        Image {
            anchors.centerIn: parent
            anchors.verticalCenterOffset: -panel.unit
            width: Math.min(implicitWidth,parent.width-2*panel.pad)
            height: Math.min(implicitHeight,parent.height-7*panel.unit)
            fillMode: Image.PreserveAspectFit
            source: panel.draftPreview ? "data:image/jpeg;base64,"+panel.draftPreview : ""
        }
        PC.TextField {
            id: startupInput
            anchors { left:parent.left; right:parent.right; bottom:parent.bottom; margins:panel.pad }
            placeholderText: "Ask about this image…"
            onTextEdited: panel.draftText=text
            onAccepted: panel.submitDraft()
            onVisibleChanged: if(!visible){ readOnly=false; clear() }
        }
    }
    Rectangle {
        anchors.fill:parent
        color:panel.paper
        visible:panel.chatting && !web.item?.loaded && !panel.draftPreview
    }
    PC.Label {
        anchors.centerIn:parent
        visible:panel.chatting && !web.item?.loaded && (!panel.draftPreview || web.item?.failed || web.status===Loader.Error)
        text:web.status===Loader.Error || web.item?.failed ? "Bun could not load. Press Esc to return." : "Opening Bun…"
        opacity:0
        onVisibleChanged: { opacity=0; if(visible)showDelay.restart();else showDelay.stop() }
        Timer { id:showDelay; interval:200; onTriggered:parent.opacity=1 }
        color: K.Theme.textColor
    }
    Rectangle {
        anchors.fill: parent
        visible: panel.overview
        radius: K.Units.cornerRadius*1.5
        color: K.Theme.backgroundColor
        border.color: K.Theme.alternateBackgroundColor
        MouseArea { anchors.fill: parent; onPressed: (mouse)=>mouse.accepted=true }
    }
    RowLayout {
        id:voiceTarget
        anchors.fill:parent
        anchors.margins:panel.pad/2
        visible:panel.listening
        spacing:panel.pad
        K.Avatar { name:"Bun"; source:Qt.resolvedUrl("Bun.jpeg"); Layout.preferredWidth:panel.unit*1.6;Layout.preferredHeight:panel.unit*1.6 }
        PC.Label { text:"Ask Bun"; font.weight:Font.DemiBold }
        PC.Label { text:panel.transcribing ? "Transcribing…" : "Hold Copilot + Space · Release both to send"; opacity:0.8; Layout.fillWidth:true; elide:Text.ElideRight }
        K.Icon { source:"audio-input-microphone-symbolic"; implicitWidth:panel.unit; implicitHeight:panel.unit }
        Keys.onReleased:event=>{
            if(event.isAutoRepeat)return
            if(event.key===Qt.Key_Meta || event.key===Qt.Key_F23)panel.finishRecording()
            if(event.key===Qt.Key_Space){
                spaceReleased.restart()
                event.accepted=true
            }
        }
        Keys.onPressed:event=>{
            if(event.key===Qt.Key_Space){
                spaceReleased.restart()
                event.accepted=true
            }
            else if(event.key===Qt.Key_Escape){panel.endVoice();panel.field.forceActiveFocus();event.accepted=true}
            else if(event.key===Qt.Key_V && (event.modifiers & Qt.ControlModifier)){
                event.accepted=true
            }
        }
    }
    RowLayout {
        anchors { left: parent.left; right: parent.right; bottom: parent.bottom }
        height:panel.rowHeight
        visible:panel.quickVisible
        spacing:K.Units.smallSpacing
        Repeater {
            model: [
                {kind:"selection", icon:"edit-select-text", label:"Ask Bun about text", tip:"Send the highlighted text to Bun for an explanation"},
                {kind:"screen", icon:"video-display", label:"Ask Bun about screen", tip:"Send a screenshot of the current monitor to Bun"}
            ]
            delegate:PC.ToolButton {
                required property var modelData
                Layout.fillWidth:true
                Layout.preferredWidth:1
                Layout.fillHeight:true
                text:modelData.label
                icon.name:modelData.icon
                icon.width:panel.unit
                icon.height:panel.unit
                display:PC.AbstractButton.TextBesideIcon
                focusPolicy:Qt.TabFocus
                enabled:!panel.collecting && !panel.pasting
                PC.ToolTip.text:modelData.tip
                PC.ToolTip.visible:hovered
                PC.ToolTip.delay:600
                onClicked:panel.askAbout(modelData.kind)
            }
        }
    }
    PC.ItemDelegate {
        anchors { left:parent.left; right:parent.right; top:parent.top }
        height:panel.rowHeight
        visible: panel.askVisible
        highlighted: panel.defaultAsk
        focusPolicy: Qt.NoFocus
        onClicked: if(!panel.queuePaste())panel.open(panel.field.text.replace(/^\?\s+/,""))
        contentItem: RowLayout {
            spacing: panel.pad
            K.Avatar { name:"Bun"; source:Qt.resolvedUrl("Bun.jpeg"); sourceSize:Qt.size(96,96); Layout.preferredWidth:panel.unit*1.65;Layout.preferredHeight:panel.unit*1.65 }
            PC.Label { Layout.fillWidth:true; elide:Text.ElideRight; text:panel.problem || (panel.pasting ? "Pasting image…" : panel.field?.text.trim()==="/new" ? "New Bun chat" : ["??","/resume","/history"].includes(panel.field?.text.trim()) ? "Resume Bun" : "Ask Bun"); font.weight:Font.DemiBold }
            PC.ToolButton {
                visible: !panel.overview
                icon.name:"edit-paste"
                text:"Paste image (Ctrl+Shift+V)"
                display:PC.AbstractButton.IconOnly
                PC.ToolTip.text:text
                PC.ToolTip.visible:hovered
                focusPolicy:Qt.NoFocus
                onClicked:panel.pasteImage()
            }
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
