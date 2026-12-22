package com.instasnap.film

import android.os.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import kotlinx.coroutines.*
import java.math.BigInteger
import org.json.JSONArray
import android.media.AudioTrack
import android.media.AudioFormat
import kotlin.math.*

private class Chime {
    private val samples=ShortArray(4320){ i->
        val t=i/48000.0
        (13000*sin(2*PI*880*t)*sin(PI*i/4320)*exp(-18*t)).toInt().toShort()
    }
    private val track=AudioTrack.Builder().setAudioFormat(AudioFormat.Builder()
        .setSampleRate(48000).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
        .setBufferSizeInBytes(samples.size*2).setTransferMode(AudioTrack.MODE_STATIC).build()
        .also{it.write(samples,0,samples.size)}
    fun play(){track.stop();track.reloadStaticData();track.play()}
    fun close(){track.release()}
}
fun Model.storyTime():Long=if(run.has("date")&&!run.isNull("date"))
    run.optLong("date")+if(run.optBoolean("freeze"))0L else pulse.coerceAtLeast(0)
    else data.optLong("at")

private fun schedule(r:J):List<J> = r.list("cues").mapNotNull{c->
    val due=if(c.s("trigger")=="time"&&!c.has("allOf"))c.optLong("ms") else r.row("pending").optLong(c.uid,-1)
    if(due<0||(c.s("ref")=="\$upload"&&r.s("bound").isEmpty()))null
    else J(c.toString()).put("ms",due).apply{if(s("ref")=="\$upload")put("ref",r.s("bound"))}
}.sortedWith(compareBy({it.optLong("ms")},{it.optInt("seq")}))

@Composable fun Projection(m:Model){
    val r=m.run
    val played=remember(m.epoch){mutableSetOf<String>()}
    val device=remember(m.epoch){m.vault.get("device")}
    val shown=remember(m.epoch){m.rows("alerts").mapTo(mutableSetOf()){it.uid}}
    LaunchedEffect(m.epoch,m.phase,r.optLong("start"),m.blocked){
        if(m.phase!="Running"||m.blocked){
            m.banner=null;m.ducked=false;m.pulse=r.optLong("elapsed")
            return@LaunchedEffect
        }
        val primary=r.s("primary")==device
        var last=-1000L
        var lastBanner=-10000L
        val tone=if(primary&&r.optBoolean("sound"))runCatching{Chime()}.getOrNull() else null
        var source=J()
        var cues=emptyList<J>()
        var index=0
        var scheduleKey=""
        try{
            while(isActive){
                val t=m.now()-r.optLong("start")
                if(t>1800000)break
                m.pulse=t
                val current=m.run
                if(current!==source){
                    source=current
                    val key=current.row("pending").toString()+current.s("bound")
                    if(key!=scheduleKey||cues.isEmpty()){
                        scheduleKey=key;cues=schedule(current);index=0
                    }
                }
                while(index<cues.size&&cues[index].optLong("ms")<=t){
                    val c=cues[index++]
                    if(!played.add(c.uid))continue
                    m.presented=played.size
                    if(t-c.optLong("ms")>350||!m.foreground)continue
                    if(c.s("device").isNotEmpty()&&device!=c.s("device"))continue
                    if(c.uid!=m.direction&&(c.s("op")=="wall"||c.s("op")=="navigate"&&m.remote)){
                        m.direct(if(c.s("op")=="wall")c.put("route","Wall") else c)
                    }
                    val staged=c.list("patch").firstOrNull{it.s("action")=="notify"}?.optJSONObject("alert")
                    if(staged!=null||c.s("op") in listOf("edge","message","comment","alert")){
                        if(primary&&t-last>=100&&m.screen.name!="Camera"){
                            if(c.s("soundPolicy")!="silent")runCatching{tone?.play()}
                            if(r.optBoolean("haptic")&&c.s("hapticPolicy")!="silent")m.activity.getSystemService(Vibrator::class.java).vibrate(VibrationEffect.createOneShot(45,90))
                            last=t
                        }
                        if(t-lastBanner>=r.optLong("bannerInterval",250)&&!c.optBoolean("noBanner")){
                            val n=staged?:notification(c,m.me,m.storyTime())
                            m.banner=n;lastBanner=t
                            launch{delay(r.optLong("dwell",2200).coerceIn(200,15000));m.banners.remove(n)}
                        }
                    }
                }
                m.ducked=primary&&tone!=null&&r.optBoolean("duck")&&t-last in 0..299
                project(m,t,cues.take(index))
                delay(40)
            }
        }finally{tone?.close();m.ducked=false}
    }
    val latest=m.rows("alerts").lastOrNull()
    LaunchedEffect(latest?.uid,m.epoch){
        if(latest!=null&&latest.s("cue").isEmpty()&&shown.add(latest.uid)&&!latest.optBoolean("read")&&m.foreground&&m.phase !in listOf("Cancelled","Paused","Failed")){
            m.banner=latest
            try{delay(2200)}finally{m.banners.remove(latest)}
        }
    }
}
private fun notification(c:J,to:String,at:Long):J{
    val type=when(c.s("op")){
        "edge"->c.s("kind")
        "alert"->"notice"
        "comment"->if(c.s("parent").isEmpty())"comment" else "reply"
        else->c.s("op")
    }
    val ref=if(c.s("op") in listOf("comment","message"))c.uid else c.s("ref")
    return obj("id" to c.uid,"cue" to c.uid,"to" to to,"author" to c.s("author"),"text" to c.s("text"),"type" to type,"ref" to ref,"at" to at)
}

private fun J.integer(key:String)=s(key).toBigIntegerOrNull()?:BigInteger.ZERO
private fun display(m:J){
    val n=(if(m.s("mode")=="lock")m.integer("locked") else m.integer("base")+m.integer("actual")+m.integer("scripted")).max(BigInteger.ZERO)
    val d=if(m.optBoolean("director")&&n>=1000000000.toBigInteger())1000000000 else if(n>=1000000.toBigInteger())1000000 else 1000
    val tenths=n*BigInteger.TEN/d.toBigInteger()
    val result=when{
        m.s("label")!=""->m.s("label")
        m.s("format")=="group"->java.text.NumberFormat.getIntegerInstance(java.util.Locale.US).format(n)
        m.s("format")=="exact"||n<1000.toBigInteger()->n.toString()
        else->java.math.BigDecimal(tenths,1).stripTrailingZeros().toPlainString()+if(d==1000)"K" else if(d==1000000)"M" else "B"
    }
    m.put("display",result)
}
private fun project(m:Model,t:Long,cues:List<J>){
    if(t<0)return
    val run=m.run
    val done=run.row("done")
    val pending=cues.filter{!done.has(it.uid)}
    val animations=run.list("animations")
    val moving=animations.isNotEmpty()||pending.any{it.s("op")=="animate"&&it.optLong("ms")+it.optLong("duration")+100>=t}
    val cursor="${pending.size}:"+if(moving)(t/100).toString() else ""
    if(m.projectionCursor==cursor)return
    m.projectionCursor=cursor
    if(pending.isEmpty()&&animations.isEmpty()){m.projected=null;return}
    // Derive each frame from the last server snapshot. Never increment a previously projected value.
    val state=J(m.data.row("state").toString())
    val posts=state.list("posts").associateBy{it.uid}
    val people=state.list("profiles").associateBy{it.uid}
    val comments=state.list("comments").associateBy{it.uid}
    fun metric(row:J,key:String):J{
        val metrics=row.row("metrics");row.put("metrics",metrics)
        return metrics.row(key).also{metrics.put(key,it)}
    }
    fun bump(row:J?,key:String){
        if(row==null)return
        val x=metric(row,key);x.put("actual",(x.integer("actual")+BigInteger.ONE).toString());display(x)
    }
    fun animate(c:J,start:Long,from:BigInteger){
        val row=posts[c.s("ref")]?:people[c.s("ref")]?:return
        val x=metric(row,c.s("key"))
        val d=c.optLong("duration").coerceAtLeast(1L)
        val dt=(t-start).coerceIn(0L,d)
        val n=from*(d-dt).toBigInteger()+c.integer("amount")*dt.toBigInteger()
        val (q,rem)=n.divideAndRemainder(d.toBigInteger())
        x.put("scripted",(if(rem.signum()<0)q-BigInteger.ONE else q).toString());display(x)
    }
    for(a in animations)animate(a,a.optLong("start"),a.integer("from"))
    for(c in pending){
        val ref=c.s("ref")
        val target=posts[ref]?:people[ref]?:comments[ref]
        val at=m.storyTime()-if(run.optBoolean("freeze"))0L else t-c.optLong("ms")
        val record=J(c.toString()).put("at",at).put("to",m.me)
        when(c.s("op")){
            "patch"->projectPatch(m,state,c,at)
            "comment"->{state.getJSONArray("comments").put(record);bump(target,"comments")}
            "message"->state.getJSONArray("messages").put(record)
            "edge"->{
                state.getJSONArray("edges").put(record)
                when(c.s("kind")){
                    "follow"->{bump(target,"followers");bump(people[c.s("author")],"following")}
                    "commentLike"->bump(target,"likes")
                    else->bump(target,c.s("kind")+"s")
                }
            }
            "counter"->if(target!=null){
                val x=metric(target,c.s("key"))
                val add=c.s("mode")=="add"
                x.put("mode",if(add)"add" else "lock").put(if(add)"base" else "locked",c.s("amount"))
                    .put("format",c.s("format")).put("label",c.s("label"));display(x)
            }
            "animate"->if(target!=null)animate(c,c.optLong("ms"),metric(target,c.s("key")).integer("scripted"))
            "presence"->people[c.s("author")]?.put("typingUntil",c.optLong("ms")+c.optLong("duration"))
                ?.put("online",c.optBoolean("online"))?.put("hideSeen",c.optBoolean("hideSeen"))
            "feed"->run.list("playlists").find{it.uid==ref}?.let{f->
                state.put("feeds",JSONArray(state.list("feeds").filter{it.s("name")!=f.s("name")}+f))
            }
        }
        if(c.s("op") in listOf("alert","comment","edge","message"))state.getJSONArray("alerts").put(notification(c,m.me,at))
    }
    m.projected=state
}
@Composable fun Wall(m:Model){
    if(m.screen.name=="Dark")return
    val at=m.storyTime()
    Column(Modifier.fillMaxSize().background(Color(0xff17181c)).padding(16.dp),horizontalAlignment=Alignment.CenterHorizontally){
        Spacer(Modifier.height(64.dp))
        Text(m.readDate(at,"EEEE, d MMMM"),color=White)
        Text(m.readDate(at,"HH:mm"),fontSize=76.sp,fontWeight=FontWeight.Light,color=White)
        Spacer(Modifier.height(18.dp))
        val real=m.rows("alerts")
        val wall=rememberLazyListState()
        LaunchedEffect(real.size){if(real.isNotEmpty())wall.scrollToItem(0)}
        LazyColumn(state=wall,verticalArrangement=Arrangement.spacedBy(7.dp)){
            items(real.asReversed(),key={it.uid}){n->
                Column(Modifier.fillMaxWidth().animateItem().background(White.copy(.91f),RoundedCornerShape(18.dp)).clickable{
                    if(n.s("to")==m.me)m.openAlert(n)else if(n.s("ref")!="")m.go("Post",n.s("ref"))
                }.padding(15.dp)){
                    Text("InstaSnap",fontSize=12.sp,color=Grey)
                    Text(m.name(n.s("author")),fontWeight=FontWeight.Bold)
                    Text(n.s("text").ifBlank{n.s("type").ifBlank{n.s("kind")}},maxLines=2)
                }
            }
        }
    }
}
// A finite disconnected run replays only cues absent from the last acknowledged
// snapshot. Never add to an already projected frame.
private fun projectPatch(m:Model,state:J,c:J,at:Long){
    val view=state.optJSONObject("director")?:J(m.data.row("view").toString()).also{state.put("director",it)}
    fun putBadge(b:J,n:BigInteger){
        val cap=b.s("cap").toBigIntegerOrNull()?:99.toBigInteger()
        val number=obj("mode" to "lock","director" to true,"locked" to n.toString(),"format" to b.s("style"))
        display(number)
        b.put("total",n.toString()).put("display",when{
            n.signum()<=0||b.s("style")=="hidden"->""
            b.s("style")=="dot"->"●"
            b.s("style") in listOf("","capped")&&n>cap->"$cap+"
            else->number.s("display")
        })
    }
    fun bumpBadge(key:String,amount:BigInteger=BigInteger.ONE){
        val b=view.row("badges").row(key)
        if(b.s("mode")=="decrement")putBadge(b,b.integer("total")+amount)
    }
    fun number(key:String,policy:J?=null,clear:Boolean=false){
        val x=view.row("numbers").row(key)
        if(policy==null&&x.s("policy")!="baseline")return
        if(policy!=null){
            if(clear)x.put("actual","0")
            if(policy.has("mode"))x.put("policy",policy.s("mode"))
            if(policy.has("amount"))x.put("base",policy.s("amount"))
            for(field in listOf("format","label"))if(policy.has(field))x.put(field,policy.s(field))
        }else x.put("actual",(x.integer("actual")+BigInteger.ONE).toString())
        if(x.s("policy")!="baseline")x.put("actual","0")
        x.put("director",true)
        display(x)
        view.row("numbers").put(key,x)
        val target=(state.list("posts")+state.list("profiles")).find{it.uid==key.substringBefore('/')}
        if(target!=null)target.row("metrics").put(key.substringAfter('/'),x)
    }
    for(e in c.list("patch")){
        val ref=e.s("ref")
        val t=view.list("threads").find{it.uid==ref}
        when(e.s("action")){
            "notify"->{
                val n=e.row("alert")
                if(n.uid==""||view.list("alerts").any{it.uid==n.uid})continue
                view.getJSONArray("alerts").put(n)
                if(!n.optBoolean("read"))bumpBadge("activity")
                val type=n.s("type")
                if(type in listOf("follow","mutual","request","accepted","suggested"))
                    view.row("relationships").put(n.s("author"),obj("following" to (type in listOf("mutual","accepted")),"follows" to (type in listOf("mutual","follow"))))
            }
            "keyframe"->number(ref,e.row("policy"),e.optBoolean("clear"))
            "follow"->view.row("relationships").put(ref,view.row("relationships").row(ref).put("following",e.optBoolean("on")))
            "state"->view.row("states").put(ref,e.optBoolean("on"))
            "typing"->t?.put("typingUntil",e.optLong("until"))
            "swap"->view.row("lists").put(ref,e.optJSONArray("rows"))
            "badge"->{
                val b=e.row("policy")
                putBadge(b,b.integer("amount"));view.row("badges").put(ref,b)
            }
            "incoming"->if(t!=null){
                if(t.integer("unread")==BigInteger.ZERO){
                    val amount=t.s("contribution").toBigIntegerOrNull()?:BigInteger.ONE
                    if(t.s("tab")=="Requests")bumpBadge("requests",amount)
                    if(t.s("tab")!="Requests"||view.row("badges").row("main").optBoolean("includeRequests"))bumpBadge("main",amount)
                }
                t.put("snippet",e.s("text")).put("at",at).put("unread",(t.integer("unread")+BigInteger.ONE).toString())
                view.getJSONArray("sent").put(obj("id" to e.uid,"author" to ref,"to" to m.me,"at" to at,"text" to e.s("text")))
            }
            "append","reply"->{
                val parent=if(e.s("action")=="reply")m.world.list("comments").find{it.uid==ref} else null
                val post=parent?.s("ref")?:ref
                view.getJSONArray("added").put(obj("id" to e.uid,"ref" to post,"parent" to parent?.uid,"at" to at,"author" to e.s("author").ifEmpty{m.me},"position" to -1,"text" to e.s("text")))
                number("$post/comments")
            }
        }
    }
}
