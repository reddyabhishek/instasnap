import {test,expect} from '@playwright/test'
test('control centre at both breakpoints',async({page})=>{
 const url=process.env.TEST_ORIGIN
 if(!url||!url.startsWith('http://127.0.0.1:'))throw Error('Use isolated local server')
 await page.goto(url)
 await page.getByLabel('Administrator').fill(process.env.TEST_LOGIN!)
 await page.getByLabel('Password').fill(process.env.TEST_PASSWORD!)
 await page.getByRole('button',{name:'Sign in'}).click()
 for(const width of [768,1280]){
  await page.setViewportSize({width,height:960})
  for(const name of ['Overview','Profiles','Content','Feeds','Messages','Notifications and Cues','Scenes and Takes','Devices','Imports and Exports','Audit','Project']){
    await page.getByRole('button',{name,exact:true}).first().click()
    await expect(page.getByRole('heading',{name,exact:true}).first()).toBeVisible()
    await page.screenshot({path:`artifacts/admin/${width}-${name}.png`,fullPage:true})
  }
 }
})
