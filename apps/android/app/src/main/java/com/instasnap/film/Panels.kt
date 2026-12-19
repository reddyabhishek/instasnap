package com.instasnap.film

import android.Manifest
import android.content.*
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import kotlinx.coroutines.*
import org.json.JSONArray
import java.io.File

@OptIn(ExperimentalMaterial3Api::class)
@Composable fun Panels(m:Model){
    val state=rememberModalBottomSheetState(skipPartiallyExpanded=true)
    ModalBottomSheet(onDismissRequest={m.sheet=""},sheetState=state,containerColor=White){
        key(m.sheet,m.ref){
            val kind=m.sheet
            val ref=m.ref
            var text by remember{mutableStateOf("")}
            var people by remember{mutableStateOf(listOf<String>())}
            var query by remember{mutableStateOf("")}
            val post=m.find("posts",ref)
            Column(Modifier.fillMaxWidth().padding(horizontal=16.dp).navigationBarsPadding()){
                when(kind){
                    "Crew"->Crew(m)
                    "Emergency"->{Text("Stop local playback?");Action("Stop",Red){m.blocked=true;m.sheet="";m.player?.pause();m.banner=null};Action("Continue"){m.sheet=""}}
                    "Retries"->{
                        val jobs=m.link.dir.listFiles().orEmpty().filter{it.extension=="review"}
                        for(job in jobs){
                            val task=J(job.readText())
                            val same=task.row("body").optInt("epoch")==m.epoch
                            if(same)Action("Retry "+task.row("body").s("op")){
                                val file=File(job.path.removeSuffix(".review"))
                                if(job.renameTo(file))m.link.schedule(file)
                                m.sheet=""
                            }else Text("Saved from a previous take")
                        }
                    }
                    "Accounts"->{
                        if(m.run.uid.isEmpty()){
                            val users=J(m.vault.get("users").ifBlank{"{}"})
                            for(user in users.keys())if(user!=m.vault.get("name"))Action(user){m.session{m.link.login(user,users.s(user))}}
                            Action("Add account"){m.me="";m.data=J();m.sheet=""}
                            Action("Log out",Red){m.session{m.link.signOut()}}
                        }else Text(m.name(m.me))
                    }
                    "Create"->{
                        for(k in listOf("Post","Reel","Story"))Action(k,Ink){
                            m.kind=k;m.draft.clear()
                            if(m.run.s("prepared")!="")m.go("Review")else m.go("Camera")
                        }
                        Action("Drafts"){recover(m)}
                    }
                    "Draft"->{
                        Action("Save draft"){m.go("Home",root=true)}
                        Action("Discard",Red){File(m.link.dir,"draft.json").delete();m.draft.clear();m.go("Home",root=true)}
                        Action("Continue editing"){m.sheet=""}
                    }
                    "More"->{
                        if(post.s("author")==m.me){
                            Action("Edit caption"){m.panel("Caption",ref)}
                            Action("Archive",Red){m.act("archive","ref" to ref,"table" to "posts");m.sheet=""}
                        }else Action("Report",Red){m.act("report","ref" to ref);m.sheet=""}
                        Action("Copy reference"){
                            m.activity.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("InstaSnap","instasnap:post:$ref"));m.sheet=""
                        }
                    }
                    "Caption","Edit comment"->{
                        val comment=kind=="Edit comment"
                        LaunchedEffect(Unit){text=if(comment)m.find("comments",ref).s("text")else post.s("caption")}
                        Input(text,"Text"){text=it}
                        Action("Save"){
                            if(comment)m.act("editComment","ref" to ref,"text" to text)
                            else m.act("editPost","ref" to ref,"caption" to text,"tags" to post.optJSONArray("tags"),"fit" to post.s("fit"))
                            m.sheet=""
                        }
                    }
                    "Comments"->Comments(m,post)
                    "Viewers","followers","following"->{
                        Text(kind,fontWeight=FontWeight.SemiBold)
                        val following=kind=="following"
                        val edges=m.rows("edges").filter{it.s("kind")== (if(kind=="Viewers")"storyView" else "follow")&&it.s(if(following)"author" else "ref")==ref}
                        LazyColumn{items(edges){e->val who=e.s(if(following)"ref" else "author");Contact(m,who){m.go("Profile",who)}}}
                    }
                    "Attachment"->{
                        val asset=m.data.list("assets").find{it.uid==ref}
                        val file=m.file(ref)
                        Box(Modifier.fillMaxWidth().height(420.dp)){
                            if(asset?.optBoolean("video")==true&&file!=null)Movie(m,file,ref,true)else Photo(file,Modifier.fillMaxSize(),true)
                        }
                    }
                    else->{
                        Text(kind,fontWeight=FontWeight.Bold)
                        Input(query,"Search"){query=it}
                        LazyColumn(Modifier.heightIn(max=320.dp)){
                            items(m.rows("profiles").filter{it.uid!=m.me&&it.s("username").contains(query,true)}){p->
                                Contact(m,p.uid,p.s("name"),if(p.uid in people)"✓"else ""){
                                    if(kind=="New message")m.go("Thread",p.uid)
                                    else people=if(p.uid in people)people-p.uid else if(people.size<10)people+p.uid else people
                                }
                            }
                        }
                        if(kind=="Share"){
                            Input(text,"Write a message…"){text=it}
                            Action("Send"){if(people.isNotEmpty()){m.act("share","ref" to ref,"to" to JSONArray(people),"text" to text);m.sheet=""}}
                        }
                    }
                }
                Spacer(Modifier.height(16.dp))
            }
        }
    }
}
@Composable fun Comments(m:Model,post:J){
    var parent by remember{mutableStateOf("")}
    var follow by remember{mutableStateOf(true)}
    var expand by remember{mutableStateOf(false)}
    val list=rememberLazyListState()
    val comments=m.rows("comments").filter{it.s("ref")==post.uid}.sortedWith(compareBy<J>{
        if(it.optBoolean("pinned")&&post.s("order")=="pinned")-1 else it.optInt("position")
    }.thenBy{it.optLong("at")*if(post.s("order")=="newest")-1 else 1})
    LaunchedEffect(comments.size,follow){if(m.run.optBoolean("live")&&follow&&comments.isNotEmpty())list.animateScrollToItem(comments.lastIndex)}
    LaunchedEffect(list.isScrollInProgress){if(list.isScrollInProgress&&list.canScrollForward)follow=false}
    Column(Modifier.fillMaxHeight(if(expand).94f else .65f)){
        Row(verticalAlignment=Alignment.CenterVertically){
            Text("Comments",Modifier.weight(1f),fontWeight=FontWeight.Bold)
            Tap(if(expand)icons.KeyboardArrowDown else icons.KeyboardArrowUp,"Expand"){expand=!expand}
        }
        LazyColumn(Modifier.weight(1f),state=list){
            items(comments,key={it.uid}){c->
                Row(Modifier.fillMaxWidth().animateItem().padding(start=if(c.s("parent")!="")28.dp else 0.dp,top=8.dp)){
                    Avatar(m,c.s("author"))
                    Column(Modifier.weight(1f).padding(horizontal=10.dp)){
                        Text(m.name(c.s("author"))+"  "+m.readDate(c.optLong("at"),"HH:mm"),fontSize=12.sp,fontWeight=FontWeight.SemiBold)
                        Text(c.s("text"))
                        Row(Modifier.horizontalScroll(rememberScrollState())){
                            if(c.s("parent")=="")Action("Reply",Grey){parent=c.uid}
                            if(c.s("author")==m.me){
                                Action("Edit",Grey){m.panel("Edit comment",c.uid)}
                                Action("Delete",Red){m.act("archive","table" to "comments","ref" to c.uid)}
                            }
                        }
                    }
                    Tap(icons.FavoriteBorder,"Like comment",if(m.edge("commentLike",c.uid))Red else Grey){m.toggle("commentLike",c.uid)}
                }
            }
        }
        if(!follow&&m.run.optBoolean("live"))Action("New comments"){follow=true}
        if(parent!="")Action("Cancel reply"){parent=""}
        Composer(m,if(parent=="")"Add a comment…" else "Reply…"){text,_->m.act("comment","ref" to post.uid,"text" to text,"parent" to parent);parent=""}
    }
}
@Composable fun Crew(m:Model){
    var pin by remember{mutableStateOf("")}
    val permissions=rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()){m.refresh++}
    Column(Modifier.verticalScroll(rememberScrollState())){
        if(pin!=m.vault.get("pin")||pin.isEmpty()){Input(pin,"Crew PIN",true){pin=it};return@Column}
        Text(m.link.host,fontWeight=FontWeight.Bold)
        Text("Profile  "+m.name(m.me)+"\nTake  "+m.epoch+" · "+m.phase+"\nClock uncertainty  "+m.uncertainty+" ms")
        Text(if(m.cached)"Media verified" else "Checking media")
        Text("Check brightness, DND, battery, volume, keyboard and gestures before rolling.")
        Action(if(m.remote)"Disable remote direction" else "Allow remote direction"){
            m.remote=!m.remote;m.vault.put("remote",m.remote.toString())
        }
        if(!m.filming)Action("Check permissions"){
            val needs=mutableListOf(Manifest.permission.CAMERA,Manifest.permission.RECORD_AUDIO)
            if(Build.VERSION.SDK_INT>=33)needs.add(Manifest.permission.POST_NOTIFICATIONS)
            permissions.launch(needs.toTypedArray())
        }
        if(m.phase=="Prepared"||m.phase=="Armed"||m.phase=="")Action("Resume after re-arm"){m.blocked=false;m.sheet=""}
        if(!m.filming)Action("Change server"){
            m.vault.drop("key");m.vault.drop("users");m.vault.drop("id");m.vault.drop("access");m.vault.drop("refresh")
            m.me="";m.sheet="";m.data=J()
        }
        Action("Emergency stop",Red){m.panel("Emergency")}
    }
}
