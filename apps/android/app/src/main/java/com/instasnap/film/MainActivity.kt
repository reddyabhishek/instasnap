package com.instasnap.film

import android.Manifest
import android.app.*
import android.content.*
import android.content.pm.PackageManager
import android.media.*
import android.os.*
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.*
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.*
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.*
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.*
import kotlinx.coroutines.*
import org.json.JSONArray
import java.io.File
import java.io.IOException
import okhttp3.Request
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okhttp3.Response
import kotlin.coroutines.resume
import java.time.*
import java.time.format.DateTimeFormatter
import kotlin.math.min

class MainActivity:ComponentActivity(){
    var card by mutableStateOf("")
    var destination by mutableStateOf("")
    override fun onNewIntent(intent:Intent){super.onNewIntent(intent);card=intent.getStringExtra("liveCard").orEmpty();destination=intent.getStringExtra("alert").orEmpty()}
    override fun onCreate(savedInstanceState:Bundle?){
        super.onCreate(savedInstanceState)
        channels();card=intent.getStringExtra("liveCard").orEmpty()
        enableEdgeToEdge()
        destination=intent.getStringExtra("alert").orEmpty()
        getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel("activity","Activity",NotificationManager.IMPORTANCE_DEFAULT))
        if(FirebaseApp.getApps(this).isNotEmpty())FirebaseMessaging.getInstance().token.addOnSuccessListener{shared(this).vault.put("push",it)}
        setContent{
            val scope=rememberCoroutineScope()
            val model=remember{Model(this,scope)}
            MaterialTheme(typography=Typography(bodyLarge=androidx.compose.ui.text.TextStyle(fontSize=14.sp,lineHeight=20.sp)),colorScheme=lightColorScheme(primary=Blue,background=Color.White,surface=Color.White,onSurface=Ink)){
                Stage(model)
            }
        }
    }
}
class Push:FirebaseMessagingService(){
    override fun onNewToken(token:String){shared(this).vault.put("push",token)}
    override fun onMessageReceived(message:RemoteMessage){
        val link=shared(this)
        val id=message.data["id"]?:return
        if(link.me!=message.data["account"]||link.vault.get("run").isNotEmpty())return
        fun acknowledge(status:String){runCatching{link.api("/delivery",obj("id" to id,"status" to status))}}
        acknowledge("received")
        if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){acknowledge("denied");return}
        val action=PendingIntent.getActivity(this,id.hashCode(),Intent(this,MainActivity::class.java).putExtra("alert",id),PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        getSystemService(NotificationManager::class.java).notify(id.hashCode(),Notification.Builder(this,"activity")
            .setSmallIcon(R.drawable.snap).setContentTitle("InstaSnap").setContentText("New activity")
            .setAutoCancel(true).setContentIntent(action).build())
        acknowledge("posted")
    }
}
data class Screen(val name:String,val ref:String="",val key:String=uuid())
val Ink=Color(0xff171a21)
val Grey=Color(0xff777d86)
val Blue=Color(0xff4ea9b5)
val Red=Color(0xffe84d69)
class Model(val activity:MainActivity,val scope:CoroutineScope){
    val link=shared(activity)
    val vault=link.vault
    var me by mutableStateOf(link.me)
    var data by mutableStateOf(J())
    var screen by mutableStateOf(Screen("Home"))
    val history=mutableStateListOf<Screen>()
    val positions=mutableMapOf<String,Long>()
    var sheet by mutableStateOf("")
    var ref by mutableStateOf("")
    var playing by mutableStateOf(true)
    var muted by mutableStateOf(false)
    var notice by mutableStateOf("")
    var loading by mutableStateOf(false)
    var cache by mutableIntStateOf(0)
    var foreground by mutableStateOf(true)
    var remote by mutableStateOf(vault.get("remote")=="true")
    var blocked by mutableStateOf(vault.get("run").isNotBlank())
    var online by mutableStateOf(false)
    var streaming by mutableStateOf(false)
    var requests=MediaRequests()
    var verified by mutableStateOf("")
    var cacheError by mutableStateOf("")
    var presented=0
    var itemIndex=0
    var ducked by mutableStateOf(false)
    var cached by mutableStateOf(false)
    var pulse by mutableLongStateOf(0)
    var clock=0L
    var uncertainty=Long.MAX_VALUE
    var draft=mutableStateListOf<File>()
    var kind by mutableStateOf("Post")
    var active by mutableStateOf("")
    var pending by mutableIntStateOf(0)
    var failed by mutableIntStateOf(0)
    val banners=mutableStateListOf<J>()
    var banner:J?
        get()=banners.lastOrNull()
        set(v){if(v==null)banners.clear()else{banners.add(v);while(banners.size>3)banners.removeAt(0)}}
    var projected by mutableStateOf<J?>(null)
    var projectionCursor=""
    var direction=""
    var player:androidx.media3.exoplayer.ExoPlayer?=null
    var lastEpoch=-1
    var versions=""
    var refresh by mutableIntStateOf(0)
    val state get()=projected?:data.row("state")
    val run get()=data.row("run")
    val phase get()=run.s("phase")
    val filming get()=phase in listOf("Armed","Running","Paused","Completed")
    val epoch get()=data.optInt("epoch")
    var highlight by mutableStateOf("")
    private var indexed:J?=null
    private var peopleIndex=emptyMap<String,J>()
    fun rows(k:String):List<J> = when(k){
        "profiles"->state.list(k)+world.list("people")
        "comments"->view.list("added")+state.list(k)+world.list(k)
        "alerts"->state.list(k)+view.list(k)
        else->state.list(k)
    }
    fun find(k:String,id:String):J{
        if(k=="profiles"&&id.startsWith("crowd:")){
            if(indexed!==world){
                indexed=world
                peopleIndex=world.list("people").associateBy{it.uid}
            }
            val p=peopleIndex[id]?:return J()
            val result=J(p.toString())
            val overrides=world.row("appearance").row(id)
            for(key in overrides.keys())result.put(key,overrides.get(key))
            val numbers=J()
            for(key in listOf("posts","followers","following","mutuals"))numbers.put(key,view.row("numbers").optJSONObject("$id/$key"))
            return result.put("metrics",numbers)
        }
        return state.list(k).firstOrNull{it.uid==id}?:J()
    }
    fun name(id:String)=find("profiles",id).let{it.s("username")+if(it.optBoolean("bot")&&it.optBoolean("verified"))" ✓" else ""}
    fun feed(k:String)=rows("feeds").firstOrNull{it.s("name")==k}?:J()
    fun ordered(k:String)=feed(k).list("entries").mapNotNull{e->find("posts",e.s("post")).takeIf{it.uid.isNotEmpty()}}
    fun file(id:String,type:String="play"):File?{
        cache
        if(id.isEmpty())return null
        val f=link.local(id,type)
        if(f.exists())return f
        requests.need(id,type)
        return null
    }
    fun direct(cmd:J){
        direction=cmd.uid
        history.clear();sheet="";highlight=""
        val route=cmd.s("route").ifEmpty{"Home"}
        val next=Screen(route,cmd.s("ref"))
        itemIndex=cmd.optInt("index",0)
        positions[next.key]=itemIndex.toLong()+if(route=="Home"&&itemIndex>0)1 else 0
        val tag=if(route=="Post")next.ref else ordered(route).getOrNull(itemIndex)?.uid
        if(tag!=null)positions[tag]=cmd.optLong("seek",0)
        playing=!cmd.optBoolean("paused")
        screen=next
        if(route=="Post"&&cmd.optBoolean("expanded"))panel("Comments",next.ref)
    }
    fun readDate(at:Long,pattern:String="d MMM yyyy"):String=Instant.ofEpochMilli(at).atZone(ZoneId.of(state.row("settings").s("zone").ifBlank{"Asia/Kolkata"})).format(DateTimeFormatter.ofPattern(pattern))
    fun now()=SystemClock.elapsedRealtime()+clock
    fun go(route:String,id:String="",root:Boolean=false){
        highlight=""
        if(root)history.clear() else history.add(screen)
        screen=Screen(route,id)
        sheet="";playing=true
        if(id.isNotEmpty()&&phase=="Running")act("open","ref" to id)
    }
    fun back(){if(sheet!="")sheet="" else screen=history.removeLastOrNull()?:Screen("Home")}
    fun panel(name:String,item:String=""){sheet=name;ref=item}
    fun edge(kind:String,item:String):Boolean{
        val flags=view.row("states")
        if(kind=="follow"&&relationship(item).has("following"))return relationship(item).optBoolean("following")
        if(flags.has("$kind/$item"))return flags.optBoolean("$kind/$item")
        if(kind=="commentLike"&&item.startsWith("comment:"))return view.row("changes").row(item).optBoolean("liked",world.list("comments").find{it.uid==item}?.optBoolean("liked")?:false)
        return rows("edges").any{it.s("kind")==kind&&it.s("ref")==item&&it.s("author")==me}
    }
    fun toggle(kind:String,item:String,on:Boolean=!edge(kind,item)){
        when{
            kind=="follow"&&rows("alerts").any{it.s("nativeRun").isNotEmpty()&&it.s("author")==item&&it.s("type") in listOf("follow","mutual","accepted","suggested")}->act("edge","kind" to kind,"ref" to item,"on" to on)
            kind=="follow"&&(item.startsWith("crowd:")||relationship(item).length()>0)->perform("follow",item,on)
            kind=="commentLike"&&item.startsWith("comment:")->perform("commentLike",item,on)
            else->act("edge","kind" to kind,"ref" to item,"on" to on)
        }
    }
    fun act(op:String,vararg pairs:Pair<String,Any?>){
        val b=obj("op" to op,"epoch" to epoch,"project" to data.s("project"),"take" to run.uid,*pairs)
        val user=me
        val key=uuid()
        scope.launch {
            try{
                withContext(Dispatchers.IO){
                    synchronized(link){if(link.me==user)link.api("/actions",b,key)}
                }
                refresh++
            }catch(e:IOException){if(user==me&&epoch==b.optInt("epoch"))link.enqueue(b,keyOverride=key)}
            catch(e:Exception){notice=e.message.orEmpty()}
        }
    }
    fun session(work:()->Unit){
        loading=true
        scope.launch{
            try{
                withContext(Dispatchers.IO){synchronized(link){work()}}
                activity.stopService(Intent(activity,Receiving::class.java))
                activity.getSystemService(NotificationManager::class.java).cancelAll()
                data=J();projected=null;history.clear();versions="";positions.clear();lastEpoch=-1;draft.clear()
                requests=MediaRequests();verified="";cached=false;me=link.me;screen=Screen("Home");sheet="";notice="";banner=null;blocked=false
                refresh++
            }catch(e:Exception){notice=if(e is Failure||e is IllegalArgumentException)e.message.orEmpty() else "Couldn’t connect. Try again."}
            loading=false
        }
    }
    fun openAlert(n:J){
        val ref=n.s("ref")
        if(n.s("to")!=me)return
        if(n.has("screen")){
            if(n.has("nativeRun"))act("read","ref" to n.uid)else perform("open",n.uid)
            val dest=n.s("destination")
            when(n.s("screen")){
                "Comments"->{go("Post",n.s("post"));highlight=dest;panel("Comments",n.s("post"))}
                "People"->panel("group",dest)
                else->go(n.s("screen"),dest)
            }
            return
        }
        act("read","ref" to n.uid)
        when(n.s("type")){
            "follow"->go("Profile",n.s("author"))
            "message"->go("Thread",n.s("author"))
            "comment","reply","commentLike","mention"->{
                val item=find("comments",ref).s("ref")
                go("Post",item.ifEmpty{ref});if(item.isNotEmpty())panel("Comments",item)
            }
            else->if(ref.isNotBlank())go("Post",ref)else go("Activity")
        }
    }
    fun permit(permission:String)=activity.checkSelfPermission(permission)==PackageManager.PERMISSION_GRANTED
    fun info()=obj("manifest" to verified,"cacheError" to cacheError,"blocked" to blocked,
        "presented" to presented,"review" to failed,"index" to itemIndex,"seek" to (player?.currentPosition?:0),
        "epoch" to epoch,"cached" to cached,"foreground" to foreground,"screen" to screen.name,"remote" to remote,
        "camera" to permit(Manifest.permission.CAMERA),"mic" to permit(Manifest.permission.RECORD_AUDIO),
        "flash" to activity.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_FLASH),
        // The v1 server reads build as the cue protocol. Keep it stable across APK updates.
        "nativeVersion" to 4,"permission" to activity.allowed(),"channel" to activity.enabledChannel(),"director" to 2,"world" to world.uid,"build" to 1,"androidVersionCode" to BuildConfig.VERSION_CODE,"free" to activity.filesDir.usableSpace,"os" to Build.VERSION.RELEASE,"model" to Build.MODEL,
        "battery" to activity.getSystemService(BatteryManager::class.java).getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY),
        "width" to activity.resources.configuration.screenWidthDp,"uncertainty" to uncertainty,"push" to vault.get("push"),"cursor" to data.s("cursor"))
    suspend fun listen(){
        val user=me
        var backoff=500L
        while(currentCoroutineContext().isActive&&user==me){
            val base=link.host.removePrefix("https://")
            val cursor=data.s("cursor").ifBlank{"0"}
            val req=Request.Builder().url("wss://$base/api/v1/events?after=$cursor")
                .header("Authorization","Bearer "+vault.get("access")).build()
            val done=CompletableDeferred<Unit>()
            val channel=link.http.newWebSocket(req,object:WebSocketListener(){
                override fun onOpen(webSocket:WebSocket,response:Response){
                    scope.launch{if(user==me){streaming=true;backoff=500L}}
                }
                override fun onMessage(webSocket:WebSocket,text:String){
                    val event=runCatching{J(text)}.getOrNull()?:return
                    scope.launch{
                        if(me==user&&event.s("project_id")==vault.get("project")&&event.optInt("epoch")>=epoch&&
                            event.optLong("stream_sequence")>data.optLong("cursor"))refresh++
                    }
                }
                override fun onClosing(webSocket:WebSocket,code:Int,reason:String){done.complete(Unit)}
                override fun onFailure(webSocket:WebSocket,t:Throwable,response:Response?){done.complete(Unit)}
            })
            try{done.await()}finally{channel.cancel();streaming=false}
            delay(backoff);backoff=min(10000L,backoff*2)
        }
    }
    suspend fun heartbeat(){
        val info=info()
        val samples=if(uncertainty>100)5 else 1
        repeat(samples){
            val start=SystemClock.elapsedRealtime()
            val response=withContext(Dispatchers.IO){link.api("/heartbeat",info)}
            val end=SystemClock.elapsedRealtime()
            if((end-start)/2<=uncertainty||samples==1){clock=response.getLong("now")-(start+end)/2;uncertainty=(end-start)/2}
        }
    }
    suspend fun update(){
        val user=me
        val pin=world
        val query=if(pin.uid.isNotBlank())"?world="+pin.uid else versions
        val result=withContext(Dispatchers.IO){link.api("/sync"+query+(if(query.isEmpty())"?" else "&")+"library=1")}
        if(result.optLong("revision")<data.optLong("revision"))return
        val expected=result.row("run").s("world")
        if(expected!=""&&expected==pin.uid)result.put("world",pin)
        if(expected!=result.row("world").uid)return
        if(result.uid!=me||user!=me||result.s("project")!=vault.get("project")||result.optInt("epoch")<lastEpoch)return
        val fresh=result.row("run")
        val newEpoch=result.optInt("epoch")
        if(newEpoch!=lastEpoch){
            if(lastEpoch>=0||fresh.uid.isNotEmpty()){
                val native=fresh.optBoolean("nativeOnly")||data.row("run").optBoolean("nativeOnly")
                data=result;projected=null;projectionCursor="";pulse=0L
                draft.clear();ref="";presented=0
                kind=fresh.s("kind").ifEmpty{"Post"}
                positions.clear();direct(fresh);banner=null;active="";muted=fresh.optBoolean("mute")
                if(!native)activity.getSystemService(NotificationManager::class.java).cancelAll()
            }
            cached=false;verified="";cacheError="";direction="";requests=MediaRequests();uncertainty=Long.MAX_VALUE
            if(fresh.uid.isBlank()||fresh.optBoolean("nativeOnly")||fresh.s("phase")=="Prepared"&&fresh.uid!=vault.get("run"))blocked=false
            lastEpoch=newEpoch
        }
        if(data.length()>0&&result.row("state").row("settings").optInt("apply")!=state.row("settings").optInt("apply")){
            versions="";refresh++
        }else versions=if(fresh.uid.isBlank())result.row("state").list("feeds").joinToString("&","?"){it.s("name")+"="+it.uid}else ""
        if(newEpoch!=data.optInt("epoch")||data===result||projected!=null||result.optLong("at")/60000!=data.optLong("at")/60000||data.s("cursor")!=result.s("cursor")||data.length()==0||versions=="?"||result.row("state").optJSONArray("feeds")?.toString()!=state.optJSONArray("feeds")?.toString()){
            data=result;projected=null;projectionCursor=""
            withContext(Dispatchers.IO){val dir=link.dir
                val temp=File(dir,"snapshot.tmp");temp.writeText(result.toString());temp.renameTo(File(dir,"snapshot"))}
        }else data.put("at",result.optLong("at"))
        if(vault.get("run")!=fresh.uid){vault.put("run",fresh.uid)}
        if(fresh.uid==""&&blocked)blocked=false
        val cmd=fresh.row("directions").row(vault.get("device"))
        if(!blocked&&phase in listOf("Running","Paused","Completed")&&cmd.uid.isNotBlank()&&cmd.uid!=direction&&(remote||cmd.s("op")=="wall")){
            direct(cmd)
        }
        online=true
        val jobs=link.dir.listFiles().orEmpty()
        pending=jobs.count{it.extension=="job"};failed=jobs.count{it.extension=="review"}
    }
}
@Composable fun Stage(m:Model){
    val life=LocalLifecycleOwner.current
    val win=m.activity.window
    DisposableEffect(life){
        val obs=LifecycleEventObserver{_,e->
            if(e==Lifecycle.Event.ON_STOP)m.foreground=false
            if(e==Lifecycle.Event.ON_START)m.foreground=true
        }
        life.lifecycle.addObserver(obs)
        onDispose{life.lifecycle.removeObserver(obs)}
    }
    val immersive=m.run.uid.isNotEmpty()&&(m.run.optBoolean("propHeader")||m.screen.name in listOf("Dark","Wall"))
    DisposableEffect(m.filming,immersive){
        if(m.filming)win.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if(immersive)WindowCompat.getInsetsController(win,win.decorView).hide(WindowInsetsCompat.Type.systemBars())
        onDispose{
            win.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            WindowCompat.getInsetsController(win,win.decorView).show(WindowInsetsCompat.Type.systemBars())
        }
    }
    LaunchedEffect(m.me){
        if(m.me.isBlank())return@LaunchedEffect
        val saved=File(m.link.dir,"snapshot")
        if(saved.exists())runCatching{
            val previous=J(saved.readText())
            if(previous.uid==m.me&&previous.s("project")==m.vault.get("project")){
                m.data=previous;m.lastEpoch=previous.optInt("epoch")
                if(previous.row("run").uid.isNotBlank()&&!previous.row("run").optBoolean("nativeOnly"))m.blocked=true
            }
        }
        m.link.dir.listFiles().orEmpty().filter{it.extension=="job"}.forEach(m.link::schedule)
        var pause=300L
        while(isActive){
            try{
                m.update()
                pause=300
            }catch(e:IOException){m.online=false;pause=min(10000,pause*2)}
            catch(e:Failure){if(e.status==401||e.status==403||e.status==410){m.me="";m.data=J();m.projected=null;m.notice="Sign in again";break}}
            val before=m.refresh
            val sleep=when{!m.foreground->10000L;!m.online->pause;m.streaming->2000L;m.filming->220L;else->450L}
            withTimeoutOrNull(sleep){while(m.refresh==before)delay(50)}
        }
    }
    LaunchedEffect(m.me,m.foreground){if(m.me.isNotBlank()&&m.foreground)m.listen()}
    LaunchedEffect(m.me,m.epoch){
        if(m.me.isBlank())return@LaunchedEffect
        while(isActive){
            runCatching{m.heartbeat()}
            delay(if(m.run.uid.isEmpty())10000 else 2000)
        }
    }
    MediaCache(m)
    LaunchedEffect(m.activity.card,m.data){
        if(m.activity.card.isNotBlank()){
            val c=J(m.activity.card)
            if(c.s("actor")==m.me&&c.s("epoch")==m.epoch.toString()&&c.s("project")==m.data.s("project")&&c.s("run")==m.run.s("playback")){
                val alert=m.find("alerts",c.uid)
                if(alert.s("nativeRun")==c.s("run")){m.activity.card="";m.openAlert(alert)}
            }
        }
    }
    LaunchedEffect(m.activity.destination,m.data){
        val dest=m.activity.destination
        if(dest.isNotEmpty()&&m.data.length()>0){
            m.openAlert(m.find("alerts",dest));m.activity.destination=""
            withContext(Dispatchers.IO){runCatching{m.link.api("/delivery",obj("id" to dest,"status" to "opened"))}}
        }
    }
    LaunchedEffect(m.notice){if(m.notice.isNotBlank()){delay(3500);m.notice=""}}
    BackHandler(m.me!=""||m.sheet!=""){
        if(m.sheet=="Review"||m.screen.name=="Review"&&m.sheet=="")m.panel("Draft")
        else m.back()
    }
    Box(Modifier.fillMaxSize().background(if(immersive)Color.Black else Color.White).then(if(immersive)Modifier else Modifier.safeDrawingPadding()).imePadding()){
        when{
            m.me.isEmpty()->Login(m)
            m.blocked->Column(Modifier.align(Alignment.Center)){Text("Rehearsal paused");TextButton(onClick={m.panel("Crew")}){Text("Crew access")}}
            m.data.length()==0->Text(if(m.online)"Loading…" else "Connecting…",Modifier.align(Alignment.Center))
            else->Actor(m)
        }
        if(m.sheet!="")Panels(m)
        if(m.notice.isNotEmpty()&&!m.filming)Surface(Modifier.align(Alignment.BottomCenter).padding(18.dp),color=Ink){Text(m.notice,Modifier.padding(14.dp),color=Color.White)}
    }
}
