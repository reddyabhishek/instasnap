package com.instasnap.film

import android.media.AudioManager
import android.media.ToneGenerator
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

@Composable fun Projection(m:Model){
    val r=m.run
    val first=remember(m.epoch){mutableStateOf(true)}
    val played=remember(m.epoch){mutableSetOf<String>()}
    LaunchedEffect(m.epoch,m.phase,r.optLong("start"),m.blocked){
        if(m.phase!="Running"||m.blocked){m.banner=null;return@LaunchedEffect}
        val cues=r.list("cues").filter{it.s("trigger")=="time"}.sortedBy{it.optLong("ms")}
        val primary=r.s("primary")==m.vault.get("device")
        var index=0
        var last=-1000L
        val tone=if(primary&&r.optBoolean("sound"))ToneGenerator(AudioManager.STREAM_MUSIC,65)else null
        try{
            while(isActive){
                val t=m.now()-r.optLong("start")
                m.pulse=t
                offlineFrame(m,t,cues)
                if(t>1800000)break
                while(index<cues.size&&cues[index].optLong("ms")<=t){
                    val c=cues[index++]
                    if(!played.add(c.uid)||t-c.optLong("ms")>350)continue
                    if(c.s("op")=="wall"||c.s("op")=="navigate"&&m.remote){
                        m.direction=c.uid;m.go(if(c.s("op")=="wall")"Wall" else c.s("route"),c.s("ref"),true)
                    }
                    if(c.s("op") in listOf("edge","message","comment","alert")&&primary&&t-last>=100&&m.foreground){
                        tone?.startTone(ToneGenerator.TONE_PROP_BEEP,85)
                        if(r.optBoolean("haptic"))m.activity.getSystemService(Vibrator::class.java).vibrate(VibrationEffect.createOneShot(45,90))
                        last=t
                    }
                }
                delay(50)
            }
        }finally{tone?.release()}
    }
    val latest=m.rows("alerts").lastOrNull()
    LaunchedEffect(latest?.uid,m.epoch){
        if(!first.value&&latest!=null&&!latest.optBoolean("read")&&m.foreground&&m.phase!="Cancelled"){
            m.banner=latest;delay(2200);m.banner=null
        }
        first.value=false
    }
}
@Composable fun Wall(m:Model){
    if(m.screen.name=="Dark")return
    val at=m.data.optLong("at")
    Column(Modifier.fillMaxSize().background(Color(0xff17181c)).padding(16.dp),horizontalAlignment=Alignment.CenterHorizontally){
        Spacer(Modifier.height(64.dp))
        Text(m.readDate(at,"EEEE, d MMMM"),color=White)
        Text(m.readDate(at,"HH:mm"),fontSize=76.sp,fontWeight=FontWeight.Light,color=White)
        Spacer(Modifier.height(18.dp))
        val scheduled=m.run.list("cues").filter{it.s("trigger")=="time"&&it.optLong("ms")<=m.pulse&&it.s("op") in listOf("comment","edge","alert","message")}
        val real=m.rows("alerts")
        val confirmed=real.map{it.s("cue")}.toSet()
        val pending=scheduled.filter{it.uid !in confirmed}
        LazyColumn(verticalArrangement=Arrangement.spacedBy(7.dp)){
            items((real+pending).asReversed(),key={it.s("cue").ifEmpty{it.uid}}){n->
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

fun offlineFrame(m:Model,t:Long,cues:List<J>){
    if(m.online||t<0)return
    val run=m.run
    val pending=cues.filter{it.optLong("ms")<=t&&!run.row("done").has(it.uid)}
    val animating=pending.any{it.s("op")=="animate"&&it.optLong("duration")+it.optLong("ms")+150>=t}
    val cursor=pending.size.toString()+if(animating)"-"+(t/100)else ""
    if(m.projectionCursor==cursor)return
    m.projectionCursor=cursor
    val state=J(m.data.row("state").toString())
    val posts=state.list("posts").associateBy{it.uid}
    val profiles=state.list("profiles").associateBy{it.uid}
    fun render(n:Long):String{
        if(n<1000)return n.toString()
        val d=if(n>=1000000)1000000 else 1000
        val digit=n%(d)/ (d/10)
        return (n/d).toString()+(if(digit>0)".$digit" else "")+if(d==1000)"K" else "M"
    }
    for(c in pending){
        val target=posts[c.s("ref")]?:profiles[c.s("ref")]
        val record=J(c.toString()).put("at",m.data.optLong("at")).put("to",m.me).put("type",c.s("op")).put("cue",c.uid)
        when(c.s("op")){
            "comment"->state.getJSONArray("comments").put(record)
            "message"->state.getJSONArray("messages").put(record)
        }
        if(c.s("op") in listOf("alert","comment","edge","message"))state.getJSONArray("alerts").put(record)
        if(target!=null){
            val key=when(c.s("op")){
                "edge"->if(c.s("kind")=="follow")"followers" else c.s("kind")+"s"
                "comment"->"comments"
                "counter","animate"->c.s("key")
                else->continue
            }
            val metrics=target.row("metrics");target.put("metrics",metrics)
            val counter=metrics.row(key);metrics.put(key,counter)
            if(c.s("op")=="counter"){
                counter.put("locked",c.s("amount")).put("mode","lock").put("display",render(c.optLong("amount")))
            }else if(counter.s("mode")!="lock"){
                if(c.s("op")=="animate"){
                    val fraction=((t-c.optLong("ms")).toDouble()/c.optLong("duration").coerceAtLeast(1)).coerceIn(0.0,1.0)
                    counter.put("scripted",kotlin.math.floor(c.optLong("amount")*fraction+counter.optLong("scripted")*(1-fraction)).toLong())
                }else counter.put("actual",counter.optLong("actual")+1)
                val n=(counter.optLong("base")+counter.optLong("actual")+counter.optLong("scripted")).coerceAtLeast(0)
                counter.put("display",if(counter.s("format")=="exact")n.toString()else render(n))
            }
        }
    }
    m.projected=state
}
