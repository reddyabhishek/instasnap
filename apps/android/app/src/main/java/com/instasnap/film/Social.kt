package com.instasnap.film

import android.Manifest
import android.content.*
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.*
import androidx.compose.animation.*
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.*
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import kotlinx.coroutines.*
import org.json.JSONArray
import java.io.File

@Composable fun Grid(m:Model,posts:List<J>){
    if(posts.isEmpty())Text("No posts yet",Modifier.padding(24.dp),color=Grey)
    else Column{
        for(row in posts.chunked(3))Row{
            for(p in row)Photo(m.file(p.strings("assets").first(),"poster"),Modifier.weight(1f).aspectRatio(1f).padding(1.dp).clickable{m.go("Post",p.uid)})
            repeat(3-row.size){Spacer(Modifier.weight(1f))}
        }
    }
}
@Composable fun Tabs(names:List<String>,tab:String,pick:(String)->Unit){
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState())){for(n in names)Action(n,if(tab==n)Ink else Grey){pick(n)}}
    HorizontalDivider(color=Color(0xffe5e5e5))
}
@Composable fun Contact(m:Model,person:String,sub:String="",right:String="",click:()->Unit){
    Row(Modifier.fillMaxWidth().clickable(onClick=click).padding(horizontal=16.dp,vertical=10.dp),verticalAlignment=Alignment.CenterVertically){
        Avatar(m,person,44,click=click)
        Column(Modifier.weight(1f).padding(horizontal=12.dp)){
            Text(m.name(person),fontWeight=FontWeight.SemiBold)
            if(sub!="")Text(sub,color=Grey,maxLines=2)
        }
        Text(right,color=Blue,fontSize=12.sp)
    }
}
@Composable fun Profile(m:Model,id:String){
    val p=m.find("profiles",id)
    val own=m.me==id
    val mine=m.rows("posts").filter{it.s("author")==id&&it.s("kind")!="Story"}.reversed()
    var tab by remember{mutableStateOf("Posts")}
    Column(Modifier.verticalScroll(rememberScrollState())){
        Header(m,p.s("username")){
            if(p.optBoolean("verified"))Icon(icons.Verified,"Verified",tint=Blue)
            if(own){
                Tap(icons.KeyboardArrowDown,"Accounts"){m.panel("Accounts")}
                Tap(icons.AddBox,"Create"){m.panel("Create")}
            }
        }
        if(p.uid.isEmpty()){Text("Account unavailable");return@Column}
        if(own&&m.pending>0)Text("Uploading…",Modifier.padding(horizontal=16.dp),color=Grey)
        if(own&&m.failed>0&&!m.filming)Action("Review failed uploads"){m.panel("Retries")}
        Column(Modifier.padding(16.dp)){
            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.SpaceBetween){
                Avatar(m,id,80){if(own)m.go("Edit")else m.go("Messages")}
                for(k in listOf("posts","followers","following"))Column(Modifier.clickable{if(k!="posts")m.panel(k,id)else tab="Posts"},horizontalAlignment=Alignment.CenterHorizontally){
                    Text(if(k=="posts")mine.size.toString()else count(p,k),fontWeight=FontWeight.Bold,fontSize=17.sp)
                    Text(k,fontSize=13.sp)
                }
            }
            Text(p.s("name"),Modifier.padding(top=12.dp),fontWeight=FontWeight.SemiBold)
            Text(p.s("bio"))
            Row{
                if(own)Action("Edit profile",Ink){m.go("Edit")}
                else{
                    Action(if(m.edge("follow",id))"Following" else "Follow"){m.toggle("follow",id)}
                    Action("Message",Ink){m.go("Thread",id)}
                }
            }
        }
        Tabs(listOf("Posts","Reels","Tagged","Reposts")+if(own)listOf("Saved")else emptyList(),tab){tab=it}
        Grid(m,when(tab){
            "Reels"->mine.filter{it.optBoolean("video")}
            "Tagged"->m.rows("posts").filter{id in it.strings("tags")}
            "Saved","Reposts"->{
                val refs=m.rows("edges").filter{it.s("author")==id&&it.s("kind")==if(tab=="Saved")"save" else "repost"}.map{it.s("ref")}
                m.rows("posts").filter{it.uid in refs}
            }
            else->mine
        })
    }
}
@Composable fun Edit(m:Model){
    val p=m.find("profiles",m.me)
    var name by remember{mutableStateOf(p.s("name"))}
    var bio by remember{mutableStateOf(p.s("bio"))}
    var photo by remember{mutableStateOf<File?>(null)}
    val pick=rememberLauncherForActivityResult(PickVisualMedia()){uri->if(uri!=null)importFiles(m,listOf(uri)){photo=it.first()}}
    Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
        Header(m,"Edit profile")
        Action(if(photo==null)"Change picture" else "Picture selected"){pick.launch(PickVisualMediaRequest(PickVisualMedia.ImageOnly))}
        Input(name,"Name"){name=it};Input(bio,"Bio"){bio=it}
        Action("Save"){
            val b=obj("op" to "profile","epoch" to m.epoch,"name" to name,"bio" to bio,"avatar" to p.s("avatar"))
            m.link.enqueue(b,listOfNotNull(photo));m.back()
        }
    }
}
@Composable fun Search(m:Model){
    var q by remember{mutableStateOf("")}
    var tab by remember{mutableStateOf("Accounts")}
    val key="recent-"+m.me
    var recent by remember{mutableStateOf(m.vault.get(key).split('\n').filter{it.isNotBlank()})}
    fun store(){m.vault.put(key,(listOf(q)+recent).distinct().take(8).joinToString("\n"))}
    Column(Modifier.verticalScroll(rememberScrollState())){
        Box(Modifier.padding(16.dp)){Input(q,"Search"){q=it}}
        if(q.isBlank()){
            if(recent.isNotEmpty())Action("Clear recent searches"){m.vault.drop(key);recent=emptyList()}
            for(term in recent)Action(term,Ink){q=term}
            Grid(m,m.ordered("Search"))
        }else{
            Tabs(listOf("Accounts","Tags","Posts"),tab){tab=it}
            val people=m.rows("profiles").filter{it.s("username").contains(q,true)||it.s("name").contains(q,true)}.sortedWith(compareBy<J>{
                val u=it.s("username")
                when{u.equals(q,true)->0;u.startsWith(q,true)->1;it.s("name").startsWith(q,true)->2;else->3}
            }.thenBy{it.uid})
            val posts=m.rows("posts").filter{it.s("caption").contains(q,true)}
            when(tab){
                "Accounts"->{
                    if(people.isEmpty())Text("No accounts found",Modifier.padding(16.dp))
                    for(p in people)Contact(m,p.uid,p.s("name")){store();m.go("Profile",p.uid)}
                }
                "Tags"->{
                    val tags=posts.flatMap{Regex("#[\\p{L}\\p{M}\\p{N}_]+").findAll(it.s("caption")).map{t->t.value}.toList()}.filter{it.contains(q,true)}.distinct()
                    if(tags.isEmpty())Text("No tags found",Modifier.padding(16.dp))
                    for(t in tags)Action(t){q=t;store();tab="Posts"}
                }
                else->Grid(m,posts)
            }
        }
    }
}
@Composable fun Composer(m:Model,hint:String,attachment:Boolean=false,send:(String,File?)->Unit){
    var text by remember{mutableStateOf("")}
    var file by remember{mutableStateOf<File?>(null)}
    val picker=rememberLauncherForActivityResult(PickVisualMedia()){uri->if(uri!=null)importFiles(m,listOf(uri)){file=it.first()}}
    Row(Modifier.fillMaxWidth().imePadding().padding(8.dp),verticalAlignment=Alignment.CenterVertically){
        if(attachment)Tap(if(file==null)icons.Image else icons.Check,"Attach"){picker.launch(PickVisualMediaRequest(PickVisualMedia.ImageAndVideo))}
        Box(Modifier.weight(1f)){Input(text,hint){text=it}}
        Action("Send"){if(text.isNotBlank()||file!=null){send(text,file);text="";file=null}}
    }
}
@Composable fun Inbox(m:Model){
    val who=m.screen.ref
    val route=m.screen.name
    val messages=m.rows("messages")
    var filter by remember{mutableStateOf("All")}
    Column{
        Header(m,if(route=="Thread")m.name(who) else route){
            if(route=="Thread")Avatar(m,who)
            if(route=="Messages")Tap(icons.Edit,"New message"){m.panel("New message")}
        }
        if(route=="Activity"){
            Tabs(listOf("All","Likes","Comments","Follows","Mentions"),filter){filter=it}
            val items=m.rows("alerts").reversed().filter{n->when(filter){
                "Likes"->n.s("type") in listOf("like","commentLike")
                "Comments"->n.s("type") in listOf("comment","reply")
                "Follows"->n.s("type")=="follow"
                "Mentions"->n.s("type")=="mention"
                else->true
            }}
            LazyColumn{
                if(items.isEmpty())item{End()}
                itemsIndexed(items){i,n->
                    DateLine(m,items,i)
                    Contact(m,n.s("author"),n.s("text").ifBlank{n.s("type")},if(n.optBoolean("read"))"" else "●"){m.openAlert(n)}
                }
            }
        }else if(route=="Messages"){
            val people=messages.reversed().map{if(it.s("author")==m.me)it.s("to")else it.s("author")}.distinct()
            LazyColumn{
                if(people.isEmpty())item{Action("Start a conversation"){m.panel("New message")}}
                items(people){id->
                    val last=messages.last{it.s("author")==id||it.s("to")==id}
                    Contact(m,id,last.s("text").ifEmpty{"Attachment"},if(last.s("to")==m.me&&!last.optBoolean("read"))"●" else ""){m.go("Thread",id)}
                }
            }
        }else{
            val rows=messages.filter{it.s("author")==who||it.s("to")==who}
            val list=rememberLazyListState()
            val person=m.find("profiles",who)
            if(person.optLong("typingUntil")>m.pulse)Text("Typing…",Modifier.padding(start=16.dp),color=Grey)
            else if(person.optBoolean("online"))Text("Active now",Modifier.padding(start=16.dp),color=Grey)
            LaunchedEffect(rows.size){
                if(rows.isNotEmpty())list.scrollToItem(rows.lastIndex)
                if(rows.any{it.s("to")==m.me&&!it.optBoolean("read")})m.act("read","thread" to who)
            }
            LazyColumn(Modifier.weight(1f).fillMaxWidth().padding(horizontal=12.dp),state=list){
                itemsIndexed(rows){i,n->
                    DateLine(m,rows,i)
                    val own=n.s("author")==m.me
                    Row(Modifier.fillMaxWidth().padding(vertical=2.dp),horizontalArrangement=if(own)Arrangement.End else Arrangement.Start){
                        Column(Modifier.widthIn(max=265.dp).background(if(own)Color(0xff6353ed)else Color(0xffefefef),RoundedCornerShape(19.dp)).padding(12.dp)){
                            if(n.s("ref")!=""){
                                val post=m.find("posts",n.s("ref"))
                                if(post.uid!="")Photo(m.file(post.strings("assets").first(),"poster"),Modifier.size(155.dp).clickable{m.go("Post",post.uid)})
                                else Text("Post unavailable")
                            }
                            if(n.s("asset")!="")Photo(m.file(n.s("asset"),"poster"),Modifier.size(155.dp).clickable{m.panel("Attachment",n.s("asset"))})
                            if(n.s("text")!="")Text(n.s("text"),color=if(own)White else Ink)
                        }
                    }
                    if(own&&i==rows.lastIndex)Text(if(n.optBoolean("read")&&!person.optBoolean("hideSeen"))"Seen" else "Sent",color=Grey,fontSize=12.sp)
                }
            }
            Composer(m,"Message…",true){text,file->
                if(file==null)m.act("message","to" to who,"text" to text)
                else m.link.enqueue(obj("op" to "message","epoch" to m.epoch,"to" to who,"text" to text),listOf(file))
            }
        }
    }
}
@Composable fun DateLine(m:Model,items:List<J>,i:Int){
    val date=m.readDate(items[i].optLong("at"))
    if(i==0||date!=m.readDate(items[i-1].optLong("at")))Box(Modifier.fillMaxWidth().padding(14.dp),contentAlignment=Alignment.Center){Text(date,color=Grey,fontSize=12.sp)}
}
@Composable fun Story(m:Model){
    val segments=m.ordered("Stories")
    var index by remember{mutableIntStateOf(segments.indexOfFirst{it.uid==m.screen.ref}.coerceAtLeast(0))}
    val story=segments.getOrNull(index)?:return
    val asset=story.strings("assets").first()
    val file=m.file(asset)
    val who=story.s("author")
    val seconds=m.data.list("assets").find{it.uid==asset}?.row("versions")?.row("play")?.optDouble("duration",0.0)?:0.0
    var progress by remember(index){mutableFloatStateOf(0f)}
    fun step(){if(index<segments.lastIndex)index++ else m.back()}
    LaunchedEffect(story.uid,file){
        if(file==null)return@LaunchedEffect
        m.toggle("storyView",story.uid,true)
        while(progress<1f){delay(50);if(m.playing&&m.foreground&&m.sheet==""&&m.phase!="Paused")progress+=(.05/seconds.takeIf{it>0}.let{it?:5.0}).toFloat()}
        step()
    }
    Box(Modifier.fillMaxSize()){
        if(story.optBoolean("video")&&file!=null)Movie(m,file,story.uid,loop=false)else Photo(file,Modifier.fillMaxSize(),true)
        Box(Modifier.fillMaxSize().pointerInput(index){
            detectTapGestures(onPress={m.playing=false;tryAwaitRelease();m.playing=true},onTap={if(it.x<size.width/3)index=maxOf(0,index-1)else step()})
        }.pointerInput(Unit){detectVerticalDragGestures{_,dy->if(dy>26)m.back()}})
        Column{
            Row(Modifier.fillMaxWidth().padding(6.dp)){segments.forEachIndexed{i,_->LinearProgressIndicator(progress={if(i<index)1f else if(i==index)progress else 0f},modifier=Modifier.weight(1f).padding(2.dp),color=White)}}
            Row(Modifier.padding(horizontal=12.dp),verticalAlignment=Alignment.CenterVertically){
                Avatar(m,who);Text(m.name(who)+"  "+m.readDate(story.optLong("at"),"HH:mm"),Modifier.weight(1f).padding(8.dp),color=White)
                Tap(icons.Close,"Close",White){m.back()}
            }
        }
        Surface(Modifier.align(Alignment.BottomCenter)){
            if(who==m.me)Row{
                Action(label(story,"views")){m.panel("Viewers",story.uid)}
                Action("Delete",Red){m.act("archive","table" to "posts","ref" to story.uid);m.back()}
            }else Composer(m,"Reply…"){text,_->m.act("message","to" to who,"ref" to story.uid,"text" to text)}
        }
    }
}
