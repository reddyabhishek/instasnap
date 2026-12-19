"""Install a client config for one application ID. No server keys enter Android."""
import json
from pathlib import Path
import sys
from xml.etree.ElementTree import Element, SubElement, ElementTree

if len(sys.argv)!=3 or sys.argv[1] not in ("cloud","set"):
    sys.exit("Supply cloud or set and the matching Firebase Android client JSON file")
variant=sys.argv[1]
data=json.loads(Path(sys.argv[2]).read_text())
if 'private_key' in data or data.get('type')=='service_account':
    sys.exit("Server credential rejected")
package='com.instasnap.film'+('.set' if variant=='set' else '')
client,=[c for c in data['client'] if c['client_info']['android_client_info']['package_name']==package]
resources=Element('resources')
for name,value in {
    'google_app_id':client['client_info']['mobilesdk_app_id'],
    'google_api_key':client['api_key'][0]['current_key'],
    'gcm_defaultSenderId':data['project_info']['project_number'],
    'project_id':data['project_info']['project_id']
}.items():
    SubElement(resources,'string',name=name,translatable='false').text=value
path=Path('apps/android/app/src')/variant/'res/values/firebase.xml'
path.parent.mkdir(exist_ok=True,parents=True)
ElementTree(resources).write(path,encoding='utf-8')
