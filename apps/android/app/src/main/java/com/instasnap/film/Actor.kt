package com.instasnap.film

import android.graphics.BitmapFactory
import android.net.Uri
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.pager.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.*
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.*
import androidx.compose.ui.unit.*
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.*
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector
import androidx.media3.ui.*
import kotlinx.coroutines.*
import java.io.File
import org.json.JSONArray

val icons=Icons.Outlined
val White=Color.White
val Black=Color.Black
@Composable fun Tap(icon:ImageVector,desc:String,tint:Color=Ink,click:()->Unit){
    IconButton(onClick=click,modifier=Modifier.size(48.dp)){Icon(icon,desc,tint=tint,modifier=Modifier.size(25.dp))}
}
@Composable fun Action(label:String,tint:Color=Blue,click:()->Unit){
    TextButton(onClick=click){Text(label,color=tint,fontWeight=FontWeight.SemiBold)}
}
@Composable fun Input(value:String,hint:String,secret:Boolean=false,change:(String)->Unit){
    OutlinedTextField(value,onValueChange=change,singleLine=true,placeholder={Text(hint)},modifier=Modifier.fillMaxWidth(),
        visualTransformation=if(secret)PasswordVisualTransformation()else VisualTransformation.None)
}
@Composable fun Login(m:Model){
    val paired=m.vault.get("key").isNotEmpty()
    var name by remember{mutableStateOf("")}
    var password by remember{mutableStateOf("")}
    var host by remember{mutableStateOf(m.link.host)}
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(28.dp),verticalArrangement=Arrangement.spacedBy(14.dp)){
        Spacer(Modifier.height(110.dp))
        Text("InstaSnap",fontSize=32.sp,fontWeight=FontWeight.Bold,letterSpacing=(-1).sp)
        if(!paired)Input(host,"https://…"){host=it}
        Input(name,if(paired)"Username" else "Pairing code"){name=it}
        Input(password,if(paired)"Password" else "New crew PIN",true){password=it}
        Button(enabled=!m.loading,onClick={
            val n=name;val p=password
            m.session{if(paired)m.link.login(n,p)else m.link.pair(host,n,p)}
            password="";name=""
        },modifier=Modifier.fillMaxWidth().height(48.dp)){Text(if(m.loading)"Connecting…" else if(paired)"Log in" else "Pair phone")}
        if(paired)Action("Crew access"){m.panel("Crew")}
    }
}
@Composable fun Photo(file:File?,modifier:Modifier,fit:Boolean=false){
    val bitmap by produceState<ImageBitmap?>(null,file){
        value=file?.let{withContext(Dispatchers.IO){BitmapFactory.decodeFile(it.path)?.asImageBitmap()}}
    }
    bitmap?.let{Image(it,null,modifier,contentScale=if(fit)ContentScale.Fit else ContentScale.Crop)}?:Spacer(modifier.background(Color(0xffeeeeee)))
}
@Composable fun Avatar(m:Model,id:String,size:Int=34,ring:Boolean=false,click:(()->Unit)?=null){
    val avatar=m.find("profiles",id).s("avatar")
    Box(Modifier.size(size.dp).clip(CircleShape).clickable{if(click!=null)click()else m.go("Profile",id)}
        .then(if(ring)Modifier.border(2.dp,Brush.linearGradient(listOf(Color(0xffffbc42),Color(0xffed2472),Color(0xff7747d9))),CircleShape).padding(4.dp)else Modifier).clip(CircleShape).background(Color(0xffeeeeee)),contentAlignment=Alignment.Center){
        if(avatar!="")Photo(m.file(avatar,"small"),Modifier.fillMaxSize())else Icon(icons.Person,null,tint=Grey,modifier=Modifier.fillMaxSize(.7f))
    }
}
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
@Composable fun Movie(m:Model,file:File,tag:String,controls:Boolean=false,crop:Boolean=false,loop:Boolean=true){
    val ctx=LocalContext.current
    val epoch=m.epoch
    var software by remember(file){mutableStateOf(android.os.Build.HARDWARE in listOf("ranchu","goldfish"))}
    var failed by remember(file){mutableStateOf(false)}
    val video=remember(file,tag,epoch,software){
        val factory=DefaultRenderersFactory(ctx).setEnableDecoderFallback(true)
        if(software)factory.setMediaCodecSelector{mime,secure,tunnel->
            MediaCodecSelector.DEFAULT.getDecoderInfos(mime,secure,tunnel).sortedByDescending{it.softwareOnly}
        }
        ExoPlayer.Builder(ctx,factory).build().apply{
        addListener(object:Player.Listener{
            override fun onPlayerError(error:PlaybackException){
                if(software)failed=true else software=true
            }
        })
        setMediaItem(MediaItem.fromUri(Uri.fromFile(file)))
        repeatMode=if(loop)Player.REPEAT_MODE_ONE else Player.REPEAT_MODE_OFF
        seekTo(m.positions[tag]?:0);prepare()
    }}
    DisposableEffect(video){
        m.player?.pause();m.player=video
        onDispose{if(m.epoch==epoch)m.positions[tag]=video.currentPosition;if(m.player===video)m.player=null;video.release()}
    }
    if(failed){Action("Retry playback",White){failed=false;video.prepare()};return}
    AndroidView(factory={PlayerView(it).apply{useController=controls;resizeMode=if(crop)AspectRatioFrameLayout.RESIZE_MODE_ZOOM else AspectRatioFrameLayout.RESIZE_MODE_FIT}},
        modifier=Modifier.fillMaxSize(),update={
            it.player=video
            video.volume=if(m.muted)0f else if(m.ducked).3f else 1f
            video.playWhenReady=m.playing&&m.foreground&&m.phase!="Paused"&&!m.blocked
        })
}
fun count(p:J,key:String)=p.row("metrics").row(key).s("display").ifBlank{"0"}
fun label(p:J,key:String):String{
    val n=count(p,key);return n+" "+(if(n=="1")key.dropLast(1)else key).replaceFirstChar{it.uppercase()}
}
@Composable fun Header(m:Model,title:String,trailing:@Composable RowScope.()->Unit={}){
    Row(Modifier.fillMaxWidth().height(56.dp).padding(horizontal=8.dp),verticalAlignment=Alignment.CenterVertically){
        if(m.history.isNotEmpty())Tap(icons.ArrowBack,"Back"){m.back()}
        Text(title,Modifier.weight(1f).padding(start=8.dp),fontSize=17.sp,fontWeight=FontWeight.Bold,maxLines=1)
        trailing()
    }
}
@Composable fun Wordmark(m:Model){
    Text("InstaSnap",Modifier.pointerInput(Unit){awaitEachGesture{
        awaitFirstDown()
        if(withTimeoutOrNull(3000){waitForUpOrCancellation();true}==null)m.panel("Crew")
    }},fontWeight=FontWeight.Bold,fontSize=24.sp,letterSpacing=(-1).sp)
}
@Composable fun Actor(m:Model){
    val screen=m.screen
    val reel=screen.name=="Reels"
    val full=screen.name in listOf("Dark","Wall","Story","Camera","Review")
    val nav=!full&&screen.name !in listOf("Thread","Edit")
    val ink=if(reel)White else Ink
    val navItems=listOf("Home" to icons.Home,"Search" to icons.Search,"Create" to icons.AddBox,"Reels" to icons.Slideshow,"Profile" to icons.Person)
    Projection(m)
    Box(Modifier.fillMaxSize().background(if(reel||full)Black else White).pointerInput(m.phase){
        if(m.phase=="Running")awaitEachGesture{
            awaitFirstDown(requireUnconsumed=false)
            var second=awaitPointerEvent()
            while(second.changes.count{it.pressed}==1)second=awaitPointerEvent()
            if(second.changes.count{it.pressed}>=2){
                if(withTimeoutOrNull(5000){while(awaitPointerEvent().changes.count{it.pressed}>=2){};true}==null)m.panel("Emergency")
            }
        }
    }){
        Column{
            if(m.filming&&m.run.optBoolean("propHeader")&&!full){
                Row(Modifier.fillMaxWidth().padding(horizontal=20.dp,vertical=5.dp),horizontalArrangement=Arrangement.SpaceBetween){
                    Text(m.readDate(m.storyTime(),"EEE d MMM  HH:mm"),color=ink,fontSize=12.sp)
                    Icon(icons.BatteryFull,null,tint=ink,modifier=Modifier.size(16.dp))
                }
            }
            Box(Modifier.weight(1f)){
                key(screen.key){
                    @OptIn(ExperimentalMaterial3Api::class)
                    @Composable fun Content(){
                    when(screen.name){
                        "Home"->Home(m)
                        "Reels"->Reels(m)
                        "Post"->{val p=m.find("posts",screen.ref);Column{Header(m,"Post");if(p.uid=="")Text("Post unavailable",Modifier.padding(16.dp))else Column(Modifier.verticalScroll(rememberScrollState())){CardPost(m,p,true)}}}
                        "Profile"->Profile(m,screen.ref.ifEmpty{m.me})
                        "Search"->Search(m)
                        "Messages","Activity","Thread"->Inbox(m)
                        "Story"->Story(m)
                        "Dark","Wall"->Wall(m)
                        "Camera"->Camera(m)
                        "Review"->Review(m)
                        "Edit"->Edit(m)
                        else->Text("Unavailable")
                    }}
                    if(screen.name in listOf("Reels","Profile","Search","Post")){
                        @OptIn(ExperimentalMaterial3Api::class)
                        PullToRefreshBox(false,onRefresh={
                            m.versions="";m.refresh++;m.act("refresh","ref" to screen.name)
                            m.screen=screen.copy(key=uuid())
                        }){Content()}
                    }else Content()
                }
            }
            if(nav)Row(Modifier.fillMaxWidth().height(56.dp),horizontalArrangement=Arrangement.SpaceEvenly,verticalAlignment=Alignment.CenterVertically){
                for((route,icon) in navItems)Tap(icon,route,ink){
                    when(route){
                        "Create"->m.panel("Create")
                        "Profile"->m.go(route,m.me,true)
                        else->m.go(route,root=true)
                    }
                }
            }
        }
        Column{m.banners.forEach{n->if(screen.name !in listOf("Wall","Dark")&&!(screen.name=="Thread"&&screen.ref==n.s("author")&&n.s("type")=="message"))Surface(Modifier.fillMaxWidth().padding(8.dp).clickable{m.openAlert(n);m.banners.remove(n)},shadowElevation=3.dp,shape=MaterialTheme.shapes.medium){
            Text(m.name(n.s("author"))+"  "+n.s("text").ifBlank{n.s("type")},Modifier.padding(16.dp),maxLines=2)
        }}}
    }
}
@OptIn(ExperimentalMaterial3Api::class)
@Composable fun Home(m:Model){
    val posts=m.ordered("Home")
    val stories=m.ordered("Stories").distinctBy{it.s("author")}
    val key=m.screen.key
    val scroll=rememberLazyListState((m.positions[key]?:0L).toInt())
    val scope=rememberCoroutineScope()
    val first=(scroll.firstVisibleItemIndex-1).coerceAtLeast(0)
    SideEffect{m.itemIndex=first}
    Prefetch(m,posts,first,m.feed("Home").optBoolean("loop"))
    DisposableEffect(key){onDispose{m.positions[key]=scroll.firstVisibleItemIndex.toLong()}}
    Column{
        Row(Modifier.fillMaxWidth().height(56.dp).padding(start=16.dp,end=6.dp),verticalAlignment=Alignment.CenterVertically){
            Wordmark(m);Spacer(Modifier.weight(1f))
            listOf("Activity" to icons.FavoriteBorder,"Messages" to icons.Send).forEach{(page,icon)->
                Box{
                    Tap(icon,page){m.go(page)}
                    if(m.rows("alerts").any{!it.optBoolean("read")&&(it.s("type")=="message")== (page=="Messages")})
                        Spacer(Modifier.align(Alignment.TopEnd).padding(7.dp).size(8.dp).background(Red,CircleShape))
                }
            }
        }
        PullToRefreshBox(false,onRefresh={m.versions="";m.refresh++;m.act("refresh","ref" to "Home");scope.launch{scroll.scrollToItem(0)}}){
            LazyColumn(Modifier.fillMaxSize(),state=scroll,userScrollEnabled=m.phase!="Paused"){
                item{
                    LazyRow(Modifier.fillMaxWidth().padding(vertical=8.dp),contentPadding=PaddingValues(horizontal=12.dp),horizontalArrangement=Arrangement.spacedBy(14.dp)){
                        items(stories){p->
                            val who=p.s("author")
                            Column(horizontalAlignment=Alignment.CenterHorizontally){
                                Avatar(m,who,68,m.ordered("Stories").any{it.s("author")==who&&!m.edge("storyView",it.uid)}){m.go("Story",p.uid)}
                                Text(m.name(who),fontSize=12.sp)
                            }
                        }
                    }
                }
                val loop=posts.isNotEmpty()&&m.feed("Home").optBoolean("loop")
                items(if(loop)Int.MAX_VALUE-2 else posts.size){index->
                    val active by remember{derivedStateOf{
                        val layout=scroll.layoutInfo
                        layout.visibleItemsInfo.filter{it.index>0}.maxByOrNull{minOf(it.offset+it.size,layout.viewportEndOffset)-maxOf(it.offset,0)}?.index==index+1
                    }}
                    CardPost(m,posts[index%posts.size],active)
                }
                if(!loop)item{End()}
            }
        }
    }
}
@Composable fun End(){Box(Modifier.fillMaxWidth().padding(36.dp),contentAlignment=Alignment.Center){Text("You're all caught up",color=Grey)}}
@Composable fun Reels(m:Model){
    val items=m.ordered("Reels")
    if(items.isEmpty()){End();return}
    val loop=m.feed("Reels").optBoolean("loop")
    val key=m.screen.key
    val pages=rememberPagerState(initialPage=(m.positions[key]?:0L).toInt()){if(loop)Int.MAX_VALUE else items.size+1}
    DisposableEffect(key){onDispose{m.positions[key]=pages.currentPage.toLong()}}
    SideEffect{m.itemIndex=pages.currentPage}
    Prefetch(m,items,pages.currentPage,loop)
    VerticalPager(pages,Modifier.fillMaxSize(),userScrollEnabled=m.phase!="Paused"){i->
        if(!loop&&i==items.size)End()else CardPost(m,items[i%items.size],pages.currentPage==i,true)
    }
}
@Composable fun CardPost(m:Model,p:J,active:Boolean,reel:Boolean=false){
    val author=p.s("author")
    val files=p.strings("assets")
    val pages=rememberPagerState{files.size}
    val tint=if(reel)White else Ink
    val liked=m.edge("like",p.uid)
    val saved=m.edge("save",p.uid)
    LaunchedEffect(active,p.uid,m.foreground){
        if(active&&m.foreground&&(m.run.uid.isBlank()||m.run.optBoolean("views"))){
            val duration=m.data.list("assets").find{it.uid==files.first()}?.row("versions")?.row("play")?.optDouble("duration",0.0)?:0.0
            delay(if(duration in 0.001..2.0)(duration*1000).toLong() else 2000L);m.toggle("view",p.uid,true)
        }
    }
    @Composable fun byline(){
        Row(Modifier.fillMaxWidth().height(54.dp).padding(start=14.dp),verticalAlignment=Alignment.CenterVertically){
            Avatar(m,author);Text(m.name(author),Modifier.padding(9.dp).weight(1f).clickable{m.go("Profile",author)},fontWeight=FontWeight.Bold,color=tint)
            Tap(icons.MoreVert,"More",tint){m.panel("More",p.uid)}
        }
    }
    @Composable fun actions(){
        Tap(if(liked)Icons.Filled.Favorite else icons.FavoriteBorder,"Like",if(liked)Red else tint){m.toggle("like",p.uid)}
        if(reel)Text(count(p,"likes"),color=tint,fontSize=12.sp)
        Tap(icons.ChatBubbleOutline,"Comment",tint){m.panel("Comments",p.uid)}
        if(reel)Text(count(p,"comments"),color=tint,fontSize=12.sp)
        Tap(icons.Repeat,"Repost",if(m.edge("repost",p.uid))Blue else tint){m.toggle("repost",p.uid)}
        Tap(icons.Send,"Share",tint){m.panel("Share",p.uid)}
    }
    @Composable fun caption(){
        var expanded by remember(p.uid){mutableStateOf(false)}
        var overflow by remember(p.uid){mutableStateOf(false)}
        val text=p.s("caption")
        if(text!="")Text(text,Modifier.clickable{expanded=!expanded},color=tint,maxLines=if(expanded)Int.MAX_VALUE else 2,onTextLayout={if(!expanded)overflow=it.hasVisualOverflow})
        if(!expanded&&overflow)Text("more",Modifier.clickable{expanded=true},color=Grey)
        val mentions=m.rows("profiles").filter{text.contains("@"+it.s("username"),true)}.map{it.uid}
        if(mentions.isNotEmpty()||p.strings("tags").isNotEmpty())LazyRow{
            items((p.strings("tags")+mentions).distinct()){id->Action("@"+m.name(id)){m.go("Profile",id)}}
        }
    }
    Column{
        if(!reel)byline()
        Box(if(reel)Modifier.fillMaxSize() else Modifier.fillMaxWidth().aspectRatio(.88f)){
            HorizontalPager(pages,Modifier.fillMaxSize()){i->
                val uid=files[i];val video=p.optBoolean("video")
                val f=m.file(uid)
                Box(Modifier.fillMaxSize()){
                    if(video&&active&&f!=null)Movie(m,f,p.uid,crop=p.s("fit")=="crop")
                    else Photo(m.file(uid,if(video)"poster" else "play"),Modifier.fillMaxSize(),p.s("fit")!="crop")
                    Box(Modifier.fillMaxSize().pointerInput(p.uid){detectTapGestures(onDoubleTap={m.toggle("like",p.uid,true)},onTap={if(video)m.playing=!m.playing})})
                }
            }
            if(files.size>1)Text("${pages.currentPage+1}/${files.size}",Modifier.align(Alignment.TopEnd).padding(12.dp).background(Black.copy(.65f),CircleShape).padding(8.dp),color=White)
            if(reel){
                Column(Modifier.align(Alignment.BottomStart).fillMaxWidth().background(Brush.verticalGradient(listOf(Color.Transparent,Black.copy(.74f)))).padding(end=56.dp,bottom=20.dp)){
                    byline()
                    Column(Modifier.padding(horizontal=16.dp)){caption();Text(label(p,"views"),color=White,fontSize=12.sp)}
                }
                Column(Modifier.align(Alignment.BottomEnd).padding(bottom=32.dp,end=5.dp),horizontalAlignment=Alignment.CenterHorizontally){actions()}
            }
            if(p.optBoolean("video"))Box(Modifier.align(if(reel)Alignment.TopEnd else Alignment.BottomEnd)){
                Tap(if(m.muted)icons.VolumeOff else icons.VolumeUp,"Sound",White){m.muted=!m.muted}
            }
        }
        if(!reel){
            if(files.size>1)Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.Center){repeat(files.size){Spacer(Modifier.padding(3.dp).size(6.dp).background(if(it==pages.currentPage)Blue else Grey,CircleShape))}}
            Row(Modifier.fillMaxWidth().padding(horizontal=4.dp)){actions();Spacer(Modifier.weight(1f));Tap(if(saved)Icons.Filled.Bookmark else icons.BookmarkBorder,"Save"){m.toggle("save",p.uid)}}
            Column(Modifier.padding(horizontal=16.dp,vertical=4.dp)){
                Text(label(p,"views")+"   "+label(p,"likes"),fontWeight=FontWeight.Bold)
                caption()
                Text(label(p,"comments"),Modifier.clickable{m.panel("Comments",p.uid)}.padding(vertical=6.dp),color=Grey)
                Text(m.readDate(p.optLong("at")),fontSize=12.sp,color=Grey)
            }
        }
    }
}
