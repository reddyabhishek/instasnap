package com.instasnap.film

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.*
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.*
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import org.json.JSONArray

val Model.world get()=data.row("world")
val Model.view get()=projected?.optJSONObject("director")?:data.row("view")
fun Model.perform(action:String,ref:String="",on:Boolean=true,text:String="")=
    act("perform","action" to action,"ref" to ref,"on" to on,"text" to text,"world" to world.uid)
fun Model.people(ref:String,kind:String):List<String>{
    if(kind=="group"&&find("alerts",ref).has("sample"))return find("alerts",ref).strings("sample")
    val key="$ref/$kind"
    val rows=view.row("lists").takeIf{it.has(key)}?:world.row("lists")
    return rows.strings(key)
}
fun Model.contact(id:String)=view.list("threads").find{it.uid==id}
fun Model.staged(id:String)=id.startsWith("crowd:")||contact(id)!=null||world.list("threads").any{it.uid==id}
fun Model.relationship(id:String)=view.row("relationships").row(id)
fun Model.followLabel(id:String)=when{
    edge("follow",id)->"Following"
    relationship(id).optBoolean("follows")||rows("edges").any{it.has("nativeRun")&&it.s("author")==id&&it.s("kind")=="follow"&&it.s("ref")==me}->"Follow back"
    else->"Follow"
}
fun Model.threadRows(who:String):List<J>{
    val template=world.list("threads").find{it.uid==who}
    val initial=template?.list("messages").orEmpty().map{raw->
        val out=raw.optBoolean("out")
        J(raw.toString()).put("author",if(out)me else who).put("to",if(out)who else me).put("read",true)
    }
    val live=rows("messages").filter{it.has("nativeRun")&&it.s("author")==who}
    return (initial+view.list("sent").filter{it.s("to")==who||it.s("author")==who}+live).sortedBy{it.optLong("at")}
}
fun Model.badge(key:String)=view.row("badges").row(key).s("display")

@Composable fun Illustration(code:String){
    val n=code.substringAfter(':').toIntOrNull()?:0
    val hue=(n*137.508f)%360f
    Canvas(Modifier.fillMaxSize().background(Brush.linearGradient(listOf(Color.hsl(hue,.64f,.76f),Color.hsl((hue+48)%360f,.51f,.42f))))){
        val w=size.width
        val fg=Color.hsl((hue+192)%360f,.42f,.23f)
        val skin=Color.hsl((n%32+14).toFloat(),.65f,.52f+(n%4)*.09f)
        drawCircle(fg,.38f*w,Offset(w*.5f,w*1.06f))
        drawCircle(fg,(.26f+.015f*(n%4))*w,Offset(.5f*w,.43f*w))
        drawCircle(skin,.23f*w,Offset(.5f*w,.5f*w))
        drawCircle(fg,.14f*w,Offset((if(n%2==0).39f else .61f)*w,.25f*w))
        for(x in listOf(.43f,.57f))drawCircle(fg,w*.022f,Offset(x*w,.5f*w))
        drawLine(fg,Offset(.46f*w,.61f*w),Offset(.54f*w,.6f*w),w*.023f,StrokeCap.Round)
    }
}
@Composable fun BadgeText(value:String,modifier:Modifier=Modifier){
    if(value.isNotEmpty())Text(value,modifier.background(Red,CircleShape).padding(horizontal=5.dp,vertical=1.dp),fontWeight=FontWeight.Bold,color=White,fontSize=12.sp,maxLines=1)
}
@Composable fun Follow(m:Model,id:String){
    val following=m.edge("follow",id)
    Button(onClick={m.toggle("follow",id)},shape=RoundedCornerShape(10.dp),
        colors=ButtonDefaults.buttonColors(containerColor=if(following)Color(0xffeceef2)else Color(0xff237684),contentColor=if(following)Ink else White),
        contentPadding=PaddingValues(horizontal=12.dp,vertical=6.dp)){
        Text(m.followLabel(id),fontSize=14.sp)
    }
}
@Composable fun ActivityRow(m:Model,n:J){
    val who=n.s("author")
    val sample=m.people(n.uid,"group")
    val target=m.find("posts",n.s("post"))
    Row(Modifier.fillMaxWidth().clickable{m.openAlert(n)}.padding(horizontal=16.dp,vertical=8.dp),verticalAlignment=Alignment.CenterVertically){
        Box(Modifier.size(44.dp)){
            if(sample.size>1)Avatar(m,sample[1],32)
            Box(Modifier.align(Alignment.BottomEnd)){Avatar(m,who,if(sample.size>1)32 else 44)}
        }
        Column(Modifier.weight(1f).padding(horizontal=12.dp)){
            Text(m.name(who),fontWeight=FontWeight.SemiBold,modifier=Modifier.clickable{m.go("Profile",who)})
            Text(n.s("text").ifEmpty{n.s("type")},fontSize=14.sp)
            Text(m.readDate(n.optLong("at"),"HH:mm"),color=Grey,fontSize=12.sp)
            if(n.s("type")=="request"&&!n.optBoolean("confirmed")){
                Row{Action("Confirm"){if(n.has("nativeRun"))m.act("cardAction","id" to n.uid,"verb" to "Confirm")else m.perform("confirm",n.uid)};Action("Delete",Grey){if(n.has("nativeRun"))m.act("cardAction","id" to n.uid,"verb" to "Delete")else m.perform("dismiss",n.uid)}}
            }
        }
        if(n.s("type") in listOf("follow","mutual","suggested","accepted"))Follow(m,who)
        else if(target.uid!="")Photo(m.file(target.strings("assets").first(),"poster"),Modifier.size(48.dp).clip(RoundedCornerShape(8.dp)))
        if(!n.optBoolean("read"))Spacer(Modifier.padding(start=4.dp).size(6.dp).background(Blue,CircleShape))
    }
}
@Composable fun Conversations(m:Model,real:List<J>){
    val threads=m.view.list("threads")
    var tab by remember(m.screen.key){mutableStateOf(if(m.screen.name=="Requests")"Requests" else "Primary")}
    val tabs=listOf("Primary")+(if(threads.any{it.s("tab")=="General"})listOf("General")else emptyList())+"Requests"
    Row(Modifier.horizontalScroll(rememberScrollState()),verticalAlignment=Alignment.CenterVertically){
        for(k in tabs)Action(k+if(k=="Requests")" "+m.badge("requests") else "",if(k==tab)Ink else Grey){tab=k}
        Action("Mark all read"){m.perform("all")}
    }
    HorizontalDivider(color=Color(0xffeceef2))
    val prepared=threads.filter{it.s("tab")==tab}
    val people=if(tab!="Primary")emptyList() else real.asReversed().map{if(it.s("author")==m.me)it.s("to")else it.s("author")}.distinct().filter{m.contact(it)==null}
    LazyColumn{
        items(prepared,key={it.uid}){t->
            val unread=t.optLong("unread")>0L
            Row(Modifier.fillMaxWidth().clickable{m.go("Thread",t.uid)}.padding(horizontal=16.dp,vertical=10.dp),verticalAlignment=Alignment.CenterVertically){
                Box{
                    Avatar(m,t.uid,48)
                    if(t.optBoolean("online"))Spacer(Modifier.align(Alignment.BottomEnd).size(12.dp).background(Color(0xff42b981),CircleShape).border(2.dp,White,CircleShape))
                }
                Column(Modifier.weight(1f).padding(horizontal=12.dp)){
                    Text(m.name(t.uid),fontWeight=if(unread)FontWeight.Bold else FontWeight.Medium,maxLines=1,overflow=TextOverflow.Ellipsis)
                    Text(t.s("snippet"),color=if(unread)Ink else Grey,fontSize=14.sp,maxLines=1,overflow=TextOverflow.Ellipsis)
                }
                Column(horizontalAlignment=Alignment.End){
                    Text(m.readDate(t.optLong("at"),"HH:mm"),fontSize=12.sp,color=Grey)
                    if(unread)BadgeText(t.s("unread"))
                }
            }
        }
        items(people){id->
            val last=real.last{it.s("author")==id||it.s("to")==id}
            Contact(m,id,last.s("text").ifEmpty{"Attachment"},if(last.s("to")==m.me&&!last.optBoolean("read"))"●" else ""){m.go("Thread",id)}
        }
        if(prepared.isEmpty()&&people.isEmpty())item{End()}
    }
}
