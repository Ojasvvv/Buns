from pathlib import Path
import shutil
base=Path(__file__).resolve().parent
out=base/'imports/org/kde/milou'
src=Path('/usr/lib64/qt6/qml/org/kde/milou')
ov=base/'overview'
ov.mkdir(exist_ok=True)
target=Path.home()/'.local/share/kwin/effects/desktopoverview/contents/ui/Overview.qml'
if not (base/'Overview.original').exists():shutil.copy(target,base/'Overview.original')
avatar = base / 'Bun.jpeg'
if not avatar.is_file():
    avatar = base / 'default-avatar.jpg'
for d in (out,ov):
    (d/'panel').mkdir(parents=True, exist_ok=True)
    shutil.copy(base/'MisoPanel.qml', d/'panel')
    shutil.copy(avatar, d/'panel'/'Bun.jpeg')
def patch(s,key,new):
    if s.count(key) != 1:
        raise ValueError(f"Unexpected KDE template. Expected exactly one match for {key!r}")
    return s.replace(key,new)
for hot,d in [(True,ov),(False,out)]:
    s=(src/'ResultsView.qml').read_text()
    s=patch(s,'import QtQuick\n','import QtQuick\nimport QtQuick.Layouts\nimport "panel" as Companion\n')
    if not hot:shutil.copy(base/'Inline.qml',d/'panel/Inline.qml')
    if hot:s=patch(s,'    delegate: ResultDelegate {','    delegate: Milou.ResultDelegate {')
    panel='''
    property var miso
''' if hot else '''
    readonly property var miso: chat
    readonly property var headerRow: queryField ? queryField.parent : null
    function outerResults() {
        if (!headerRow) return null
        let child=listView
        while (child && child.parent!==headerRow.parent) child=child.parent
        return child
    }
    Binding {
        target: listView.outerResults()
        property: "visible"
        when: (listView.webFallback || chat.chatting) && !!listView.headerRow
        value: false
    }
    Companion.MisoPanel {
        id: chat
        parent: listView.headerRow ? listView.headerRow.parent : listView
        field: listView.queryField
        Connections {
            target: listView
            function onQueryStringChanged() {
                if (listView.queryString.startsWith("??")) chat.checkHandoff()
            }
        }
        hint: listView.suggest
        defaultAsk: listView.defaultAsk
        webAlternative: listView.webFallback
        Layout.fillWidth: true
        Layout.minimumWidth: chatting ? Math.min((expanded?55:40)*unit,Screen.width*0.88) : 0
        Layout.minimumHeight: implicitHeight
        Layout.maximumHeight: implicitHeight
    }
    Binding {
        target: listView.headerRow
        property: "visible"
        when: chat.chatting && !!listView.headerRow
        value: false
    }
    Connections {
        target: listView.Window.window
        function onVisibleChanged() {
            if (!listView.Window.window.visible) {
                listView.queuedQuestion=""
                chat.chatting=false
            }
        }
    }
'''
    s=patch(s,'    id: listView','    id: listView\n'+panel+'''
    property string queuedQuestion: ""
    readonly property bool explicitAsk: /^(?:\\?\\s+|\\?\\?(?: [a-z0-9-]+)?$|\\/(?:resume|new|history)$)/.test(queryString)
    function onlyGenericWeb() {
        if(count!==1 || !queryString.trim() || /^\\S+[:!]/.test(queryString)) return false
        let id=String(model.data(model.index(0,0),Milou.ResultsModel.IdRole))
        if (!id.startsWith("krunner_webshortcuts_")) return false
        let q=queryString.trim().toLowerCase()
        try {id=decodeURIComponent(id.replace(/\\+/g," "))} catch(e) {}
        return id.toLowerCase().includes(q)
    }
    readonly property bool webFallback: !querying && onlyGenericWeb()
    readonly property bool suggest: queryString.trim()!=="" && !miso?.chatting
    readonly property bool defaultAsk: !singleRunner && (explicitAsk || webFallback || (!querying && count===0 && queryString!=="?"))
    function askMiso(t) {
        queuedQuestion=""
        runAutomatically=false
        miso.open(t.replace(/^\\?\\s+/,""))
    }
    Timer {
        id: awaitMatches
        interval: 55
        repeat: true
        running: listView.queuedQuestion!==""
        onTriggered: {
            let t=listView.queuedQuestion
            if (!t || t!==listView.queryString) { listView.queuedQuestion=""; return }
            if (listView.querying) return
            listView.queuedQuestion=""
            if (listView.count>0 && !listView.onlyGenericWeb()) listView.runNative(null)
            else listView.askMiso(t)
        }
    }
''')
    s=patch(s,'    function runCurrentIndex(event) {','''    function runCurrentIndex(event) {

        if (miso && miso.queuePaste()) {
            queuedQuestion=""
            runAutomatically=false
            return
        }
        if (miso && queryString.trim() && (forceChat || (event && (event.modifiers & Qt.AltModifier)))) {
            askMiso(queryString)
            return
        }
        if (miso && !singleRunner && queryString.trim() && queryString!=="?") {
            if (onlyGenericWeb() && !activeFocus && !(event && event.modifiers & (Qt.ControlModifier | Qt.ShiftModifier))) {
                if(querying) queuedQuestion=queryString
                else askMiso(queryString)
                return
            }
            if (count===0 || pendingFirstResults) {
                queuedQuestion=queryString
                return
            }
        }
        runNative(event)
    }
    function runNative(event) {''')
    s=patch(s,'        onQueryStringChanged: () => {','        onQueryStringChanged: () => {\n            listView.queuedQuestion=""')
    s=patch(s,'    property alias queryString: resultModel.queryString','''    property string queryString: ""
    readonly property bool forceChat: !singleRunner && explicitAsk''')
    s=patch(s,'        id: resultModel','        id: resultModel\n        queryString: listView.forceChat ? "" : listView.queryString')
    s=s.replace('        resultModel.queryString = queryString','        listView.queryString = queryString')
    (d/('MisoResults.qml' if hot else 'ResultsView.qml')).write_text(s)
s=(base/'Overview.original').read_text()
s=patch(s,'import QtQuick\n','import QtQuick\nimport "panel" as Companion\n')
s=patch(s,'    Keys.forwardTo: [allDesktopHeaps.currentHeap, searchField, searchResults]','    Keys.forwardTo: chat.chatting ? [chat] : [allDesktopHeaps.currentHeap, searchField, searchResults]')
s=patch(s,'    Keys.onPressed: (event) => {','    Keys.onPressed: (event) => {\n        if (chat.chatting) { if (event.key===Qt.Key_Escape) chat.leave(); return }')
s=patch(s,'        id: topBar','        id: topBar\n        visible: !chat.chatting')
s=patch(s,'            id: searchField','''            id: searchField
            Keys.onReturnPressed: (e) => { if (searchResults.item) searchResults.item.submit(e); else e.accepted=false }
            Keys.onEnterPressed: (e) => { if (searchResults.item) searchResults.item.submit(e); else e.accepted=false }''')
s=patch(s,'        id: desktopGrid','        id: desktopGrid\n        visible: !chat.chatting')
s=patch(s,'    Loader {\n        id: searchResults','''    Companion.MisoPanel {
        id: chat
        overview: true
        onHandoff: effect.deactivate()
        field: searchField
        hint: !!searchResults.item && searchResults.item.suggest
        defaultAsk: !!searchResults.item && searchResults.item.defaultAsk
        webAlternative: !!searchResults.item && searchResults.item.webAlternative
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.top: desktopBar.bottom
        anchors.topMargin: chat.chatting ? Kirigami.Units.largeSpacing : topBar.height+Kirigami.Units.largeSpacing*2+(searchResults.item ? searchResults.item.resultsHeight : 0)
        width: Math.min(parent.width*0.82,Math.max(parent.width*(chat.expanded && chat.chatting?0.72:0.5),Kirigami.Units.gridUnit*28))
        height: Math.min(implicitHeight,parent.height-y-Kirigami.Units.largeSpacing)
    }
    Loader {
        id: searchResults''')
s=patch(s,'            Milou.ResultsView {','''            readonly property bool webAlternative: milouView.webFallback
            readonly property bool suggest: milouView.suggest
            readonly property bool defaultAsk: milouView.defaultAsk
            readonly property real resultsHeight: milouView.visible ? milouView.height : 0
            function submit(e){ milouView.runCurrentIndex(e) }
            MisoResults {
                miso: chat''')
s=s.replace("height: effect.filterWindows", "visible: !webFallback\n                height: effect.filterWindows")
s=s.replace('anchors.bottom: parent.bottom\n                anchors.horizontalCenter: parent.horizontalCenter\n                width: parent.width / 2\n                visible: !webFallback', 'anchors.top: parent.top\n                anchors.topMargin: Kirigami.Units.largeSpacing\n                anchors.horizontalCenter: parent.horizontalCenter\n                width: chat.width\n                clip: true\n                visible: !webFallback')
s=s.replace(': parent.height - Kirigami.Units.largeSpacing\n\n                queryString', ': Math.min(contentHeight, Math.max(0, parent.height - chat.implicitHeight - Kirigami.Units.largeSpacing*3))\n\n                queryString')
(ov/'Overview.qml').write_text(s)
