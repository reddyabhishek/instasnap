package com.instasnap.film

import android.Manifest
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.shape.RoundedCornerShape
import android.annotation.SuppressLint
import android.media.MediaMetadataRetriever
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.*
import androidx.camera.core.*
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.*
import androidx.camera.video.VideoCapture
import androidx.camera.view.PreviewView
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.*
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.media3.common.MediaItem
import androidx.media3.transformer.*
import kotlinx.coroutines.*
import java.io.File
import org.json.JSONArray

fun importFiles(m:Model,uris:List<Uri>,done:(List<File>)->Unit){
    val folder=m.link.dir
    m.scope.launch{
        try{
            val files=withContext(Dispatchers.IO){
                uris.map{uri->
                    val cr=m.activity.contentResolver
                    val video=cr.getType(uri)?.startsWith("video/")==true
                    val out=File(folder,uuid()+if(video)".mp4" else ".jpg")
                    cr.openInputStream(uri)!!.use{src->out.outputStream().use{src.copyTo(it)}}
                    require(out.length() in 1L..(if(video)1073741824L else 26214400L))
                    out
                }
            }
            if(files.isNotEmpty())done(files)
        }catch(e:Exception){m.notice="Check file size and format"}
    }
}
fun review(m:Model,files:List<File>){
    if(files.isEmpty())return
    if(files.size>1&&(m.kind!="Post"||files.any{it.extension=="mp4"})){m.notice="Choose up to ten photos or one video";return}
    m.draft.clear();m.draft.addAll(files)
    val record=obj("kind" to m.kind,"files" to JSONArray(files.map{it.name}))
    File(m.link.dir,"draft.json").writeText(record.toString())
    m.go("Review")
}
fun recover(m:Model){
    val file=File(m.link.dir,"draft.json")
    if(file.exists()){
        val record=J(file.readText())
        m.kind=record.s("kind")
        review(m,record.strings("files").map{File(m.link.dir,it)}.filter{it.exists()&&it.length()>0})
    }else{
        val last=m.link.dir.listFiles().orEmpty().filter{it.name.startsWith("capture-")&&it.length()>0}.maxByOrNull{it.lastModified()}
        if(last!=null)review(m,listOf(last))else m.notice="No drafts"
    }
}
@SuppressLint("MissingPermission")
@Composable fun Camera(m:Model){
    val ctx=m.activity
    val life=LocalLifecycleOwner.current
    val preview=remember{PreviewView(ctx)}
    var allowed by remember{mutableStateOf(m.permit(Manifest.permission.CAMERA))}
    var mic by remember{mutableStateOf(m.permit(Manifest.permission.RECORD_AUDIO))}
    var front by remember{mutableStateOf(false)}
    var video by remember{mutableStateOf(m.kind=="Reel")}
    var camera by remember{mutableStateOf<androidx.camera.core.Camera?>(null)}
    var torch by remember{mutableStateOf(false)}
    var recording by remember{mutableStateOf<Recording?>(null)}
    var seconds by remember{mutableIntStateOf(0)}
    var error by remember{mutableStateOf("")}
    val permission=rememberLauncherForActivityResult(RequestMultiplePermissions()){
        allowed=m.permit(Manifest.permission.CAMERA);mic=m.permit(Manifest.permission.RECORD_AUDIO)
    }
    val gallery=rememberLauncherForActivityResult(PickMultipleVisualMedia(10)){uris->importFiles(m,uris){review(m,it)}}
    val capture=remember{ImageCapture.Builder().build()}
    val mirror=m.run.optBoolean("mirror")
    val recorder=remember(mirror){
        val quality=QualitySelector.fromOrderedList(listOf(Quality.FHD,Quality.HD),FallbackStrategy.lowerQualityOrHigherThan(Quality.HD))
        VideoCapture.Builder(Recorder.Builder().setQualitySelector(quality).build())
            .setMirrorMode(if(mirror)MirrorMode.MIRROR_MODE_ON_FRONT_ONLY else MirrorMode.MIRROR_MODE_OFF)
            .setTargetFrameRate(android.util.Range(30,30)).build()
    }
    DisposableEffect(front,video,allowed){
        var disposed=false
        val future=ProcessCameraProvider.getInstance(ctx)
        val executor=ctx.mainExecutor
        future.addListener({
            if(!disposed&&allowed)try{
                val provider=future.get()
                provider.unbindAll()
                val surface=Preview.Builder().build().also{it.setSurfaceProvider(preview.surfaceProvider)}
                val selector=if(front)CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
                camera=provider.bindToLifecycle(life,selector,surface,if(video)recorder else capture)
                torch=false;error=""
            }catch(e:Exception){error="Camera unavailable. Try switching lenses."}
        },executor)
        onDispose{disposed=true;recording?.stop();camera=null;if(future.isDone)runCatching{future.get().unbindAll()}}
    }
    Box(Modifier.fillMaxSize().background(Black)){
        if(allowed)AndroidView({preview},Modifier.fillMaxSize())
        Column(Modifier.fillMaxWidth().background(Black.copy(alpha=.36f)).padding(12.dp),horizontalAlignment=Alignment.CenterHorizontally){
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){
                Tap(icons.Close,"Close",White){if(recording==null)m.back()else recording?.stop()}
                if(recording==null){
                    if(video)Tap(if(mic)icons.Mic else icons.MicOff,"Microphone",White){
                        if(!m.permit(Manifest.permission.RECORD_AUDIO)&&!m.filming)permission.launch(arrayOf(Manifest.permission.RECORD_AUDIO))
                        else mic=!mic&&m.permit(Manifest.permission.RECORD_AUDIO)
                    }
                    if(camera?.cameraInfo?.hasFlashUnit()==true&&!front)Tap(if(torch)icons.FlashOn else icons.FlashOff,"Torch",White){
                        torch=!torch;camera?.cameraControl?.enableTorch(torch)
                    }
                    Tap(icons.Cameraswitch,"Switch lens",White){front=!front}
                }else Text("%02d:%02d".format(seconds/60,seconds%60),color=White)
            }
            if(!allowed&&!m.filming)Action("Allow camera",White){permission.launch(arrayOf(Manifest.permission.CAMERA,Manifest.permission.RECORD_AUDIO))}
            if(error!="")Text(error,color=White)
            if(m.link.dir.usableSpace<2147483648L&&!m.filming)Text("Less than 2 GB free",color=White)
        }
        Column(Modifier.align(Alignment.BottomCenter).fillMaxWidth().background(Black.copy(alpha=.38f)).padding(20.dp),horizontalAlignment=Alignment.CenterHorizontally){
            if(recording==null&&m.kind!="Reel")Row{Action("Photo",if(video)Grey else White){video=false};Action("Video",if(video)White else Grey){video=true}}
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceEvenly,verticalAlignment=Alignment.CenterVertically){
                if(recording==null)Tap(icons.Image,"Gallery",White){gallery.launch(PickVisualMediaRequest(if(m.kind=="Reel")PickVisualMedia.VideoOnly else PickVisualMedia.ImageAndVideo))}
                Box(Modifier.size(76.dp).border(3.dp,White,CircleShape).padding(if(recording==null)6.dp else 19.dp).background(if(video)Red else White,CircleShape).clickable(enabled=camera!=null){
                    if(recording!=null){recording?.stop();return@clickable}
                    val file=File(m.link.dir,"capture-${m.epoch}-${uuid()}"+if(video)".mp4" else ".jpg")
                    val executor=ctx.mainExecutor
                    try{
                        if(video){
                            seconds=0
                            var pending=recorder.output.prepareRecording(ctx,FileOutputOptions.Builder(file).build())
                            if(mic&&m.permit(Manifest.permission.RECORD_AUDIO))pending=pending.withAudioEnabled()
                            recording=pending.start(executor){event->
                                if(event is VideoRecordEvent.Status){
                                    seconds=(event.recordingStats.recordedDurationNanos/1000000000L).toInt()
                                    if(seconds>=180)recording?.stop()
                                }
                                if(event is VideoRecordEvent.Finalize){
                                    recording=null
                                    if(file.length()>0&&duration(file)>0){
                                        if(m.screen.name=="Camera")review(m,listOf(file))
                                    }else error="Recording interrupted. Try again."
                                }
                            }
                        }else capture.takePicture(ImageCapture.OutputFileOptions.Builder(file).build(),executor,object:ImageCapture.OnImageSavedCallback{
                            override fun onImageSaved(output:ImageCapture.OutputFileResults){review(m,listOf(file))}
                            override fun onError(exception:ImageCaptureException){error="Couldn’t save photo"}
                        })
                    }catch(e:Exception){error="Check permissions and available space"}
                })
                if(recording==null)Spacer(Modifier.size(48.dp))
            }
        }
    }
}
fun duration(file:File)=runCatching{
    val reader=MediaMetadataRetriever()
    try{reader.setDataSource(file.path);reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLong()?:0L}
    finally{reader.release()}
}.getOrDefault(0L)

@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
@Composable fun Review(m:Model){
    val prepared=m.run.s("prepared").takeIf{m.draft.isEmpty()}.orEmpty()
    val source=m.draft.firstOrNull()?:m.file(prepared)
    if(source==null){Action("Return",White){m.back()};return}
    val total=remember(source){duration(source)/1000f}
    val video=total>0
    val limit=if(m.kind=="Story")60f else 180f
    var range by remember{mutableStateOf(0f..minOf(total,limit))}
    var cover by remember{mutableFloatStateOf(0f)}
    var caption by remember{mutableStateOf("")}
    var tags by remember{mutableStateOf(listOf<String>())}
    var crop by remember{mutableStateOf("fit")}
    var edit by remember{mutableStateOf<File?>(null)}
    var exporting by remember{mutableStateOf(false)}
    val transformer=remember{Transformer.Builder(m.activity).build()}
    DisposableEffect(Unit){onDispose{transformer.cancel()}}
    Column(Modifier.fillMaxSize().background(White).verticalScroll(rememberScrollState())){
        Header(m,"Review"){
            Action("Share"){
                if(m.kind=="Reel"&&!video){m.notice="Select a video";return@Action}
                if(video&&(range.endInclusive-range.start !in .95f..limit||exporting)){m.notice="Check trim length";return@Action}
                val body=obj("op" to "publish","epoch" to m.epoch,"kind" to m.kind,"caption" to caption,"tags" to JSONArray(tags),"fit" to if(crop=="fit")"fit" else "crop")
                if(prepared!="")body.put("assets",JSONArray(listOf(prepared)))
                val options=obj("start" to range.start,"end" to range.endInclusive,"mute" to m.muted,"crop" to crop,"cover" to cover)
                m.link.enqueue(body,m.draft.toList(),options)
                File(m.link.dir,"draft.json").delete();m.draft.clear();m.pending++;m.go("Profile",m.me,true)
            }
        }
        Box(Modifier.fillMaxWidth().padding(horizontal=16.dp).height(336.dp).clip(RoundedCornerShape(12.dp)).background(Black)){
            if(video)Movie(m,edit?:source,"review-"+source.name,true,crop=="reel")
            else if(m.draft.size>1){
                val pages=androidx.compose.foundation.pager.rememberPagerState{m.draft.size}
                androidx.compose.foundation.pager.HorizontalPager(pages,Modifier.fillMaxSize()){i->
                    Photo(m.draft.getOrNull(i),Modifier.fillMaxSize(),crop=="fit")
                }
                Text("${pages.currentPage+1}/${m.draft.size}",Modifier.align(Alignment.TopEnd).padding(12.dp),color=White)
            }else Photo(source,Modifier.fillMaxSize(),crop=="fit")
        }
        Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
            if(prepared.isEmpty()){
                Tabs(if(video)listOf("fit","reel")else listOf("fit","square","portrait"),crop){crop=it}
                if(video&&total>0){
                    Text("Trim  %.1f – %.1f s".format(range.start,range.endInclusive))
                    RangeSlider(value=range,onValueChange={range=it;edit=null},valueRange=0f..total)
                    Text("Cover  %.1f s".format(cover))
                    Slider(value=cover.coerceIn(0f,total),onValueChange={cover=it;m.player?.seekTo((it*1000).toLong())},valueRange=0f..total)
                    Row{
                        Action(if(m.muted)"Unmute" else "Mute"){m.muted=!m.muted}
                        Action(if(exporting)"Preparing…" else "Preview trim"){
                            if(exporting||range.endInclusive-range.start<.95f)return@Action
                            val output=File(m.activity.cacheDir,uuid()+".mp4")
                            val clip=MediaItem.Builder().setUri(Uri.fromFile(source)).setClippingConfiguration(
                                MediaItem.ClippingConfiguration.Builder().setStartPositionMs((range.start*1000).toLong()).setEndPositionMs((range.endInclusive*1000).toLong()).build()).build()
                            val item=EditedMediaItem.Builder(clip).setRemoveAudio(m.muted).build()
                            transformer.removeAllListeners()
                            transformer.addListener(object:Transformer.Listener{
                                override fun onCompleted(composition:androidx.media3.transformer.Composition,exportResult:ExportResult){edit=output;exporting=false}
                                override fun onError(composition:androidx.media3.transformer.Composition,exportResult:ExportResult,exportException:ExportException){exporting=false;m.notice="Couldn’t prepare preview"}
                            })
                            exporting=true
                            runCatching{transformer.start(item,output.path)}.onFailure{exporting=false;m.notice="Check trim"}
                        }
                    }
                }
            }
            Input(caption,"Write a caption…"){caption=it}
            Text("Tag people",color=Grey)
            for(p in m.rows("profiles").filterNot{it.uid.startsWith("crowd:")})Action((if(p.uid in tags)"✓ " else "")+p.s("username")){
                tags=if(p.uid in tags)tags-p.uid else if(tags.size<20)tags+p.uid else tags
            }
        }
    }
}
