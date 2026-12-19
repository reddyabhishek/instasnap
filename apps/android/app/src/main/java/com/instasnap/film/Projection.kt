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
