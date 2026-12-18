import QtQuick
import QtWebEngine
import QtWebChannel
import org.kde.kirigami as K
WebEngineView {
    id: view
    property bool streaming: false
    property bool loaded: false
    readonly property bool presenting: panel.chatting && panel.ready && !panel.pasting
    property int serial: 0
    onPresentingChanged: {
        streaming=false
        loaded=false
        if(presenting)serial++
    }
    property bool failed: false
    readonly property url entry: Qt.resolvedUrl("../../../../../dist/index.html")
    url:entry
    focus:true
    backgroundColor: panel.paper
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
        propertyUpdateInterval: 0
        registeredObjects:[QtObject {
            id: api
            WebChannel.id:"bun"
            signal result(string token,string value)
            readonly property int session: view.presenting ? view.serial : 0
            function reveal(token, response){
                if(!session || !token.startsWith(session+"/"))return
                const draft=(panel.draftPreview || panel.draftText) ?
                    {text:panel.draftText, response:response, submit:panel.submitOnReady} : {}
                result(token,JSON.stringify(draft))
                view.loaded=true
                panel.draftPreview=""
                panel.draftImage=""
                panel.draftText=""
                panel.earlySend=null
                panel.submitOnReady=false
                view.focusChat()
            }
            function request(token:string, op:string, payload:string) {
                if(!session || !token.startsWith(session+"/"))return
                if (op==="ready"){
                    if(panel.earlySend)panel.earlySend.then(raw=>api.reveal(token,JSON.parse(raw)))
                    else reveal(token,null)
                    return
                }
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
                const state=op==="chatState"
                const revision=state ? JSON.parse(payload) : ""
                const wait=state && !!revision && view.streaming
                panel.service(wait?"nextState":op,state?revision:payload,raw=>{
                    if(!api.session || !token.startsWith(api.session+"/"))return
                    if(state){
                        const s=JSON.parse(raw)
                        view.streaming=!!s.busy
                        if(revision){
                            api.result(token,raw)
                            return
                        }
                        if(!view.loaded)s.theme=panel.K.Theme.backgroundColor.hslLightness<0.5?"dark":"light"
                        if(panel.draftImage){
                            s.draftImage=panel.draftImage
                            s.draftPreview=panel.draftPreview
                            s.draftText=panel.draftText
                        }
                        if(panel.anchor){s.anchor=panel.anchor;panel.anchor=""}
                        if(panel.problem){s.warning=panel.problem;panel.problem=""}
                        raw=JSON.stringify(s)
                    }
                    api.result(token,raw)
                })
            }
        }]
    }
}
