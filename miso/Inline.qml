import QtQuick
import QtWebEngine
import QtWebChannel
import org.kde.kirigami as K
WebEngineView {
    id: view
    property bool loaded: false
    property bool failed: false
    readonly property url entry: Qt.resolvedUrl("../../../../../dist/index.html")
    url:entry
    focus:true
    backgroundColor: K.Theme.backgroundColor
    profile: WebEngineProfile {offTheRecord:true}
    settings.javascriptCanAccessClipboard:false
    settings.javascriptCanOpenWindows:false
    settings.localContentCanAccessRemoteUrls:false
    settings.localStorageEnabled:false
    settings.pluginsEnabled:false
    settings.fullScreenSupportEnabled:false
    onNavigationRequested: r=>{
        if(r.isMainFrame && String(r.url).split("#")[0]===String(view.entry))return
        r.action=WebEngineNavigationRequest.IgnoreRequest
        if(r.navigationType===WebEngineNavigationRequest.LinkClickedNavigation && /^https?:\/\//i.test(String(r.url))) Qt.openUrlExternally(r.url)
    }
    onContextMenuRequested: request=>request.accepted=true
    onLoadingChanged:r=>{if(r.status===WebEngineView.LoadFailedStatus)failed=true}
    function focusChat(){forceActiveFocus()}
    TextEdit {id:clipboard;visible:false;textFormat:TextEdit.PlainText}
    webChannel:WebChannel {
        registeredObjects:[QtObject {
            id: api
            WebChannel.id:"bun"
            signal result(string token,string value)
            function request(token:string, op:string, payload:string) {
                if(op==="height"){panel.preferred=Math.max(260,Math.min(1300,Number(payload)));return}
                if (op==="ready"){view.loaded=true;return}
                if (op==="leave"){Qt.callLater(panel.leave);return}
                if (op==="copy"){
                    clipboard.text=JSON.parse(payload)
                    clipboard.selectAll()
                    clipboard.copy()
                    clipboard.clear()
                    result(token,"{}")
                    return
                }
                if (op==="fullscreen"){
                    panel.expanded=!panel.expanded
                    result(token,JSON.stringify({full:panel.expanded}))
                    return
                }
                if(!["chatState","askRich","stop","new","image","thumb","ingest","export"].includes(op))return
                panel.service(op,op==="chatState"?JSON.parse(payload):payload,raw=>{
                    if(op==="chatState" && !JSON.parse(payload)){
                        const s=JSON.parse(raw)
                        s.theme=K.Theme.backgroundColor.hslLightness<0.5?"dark":"light"
                        if(panel.anchor)s.anchor=panel.anchor
                        if(panel.problem){s.warning=panel.problem;panel.problem=""}
                        raw=JSON.stringify(s)
                    }
                    api.result(token,raw)
                })
            }
        }]
    }
}
