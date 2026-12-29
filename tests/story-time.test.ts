import test from 'node:test'
import assert from 'node:assert/strict'
import {parseStory,storyInput} from '../apps/admin/story-time.ts'

test('Project wall times handle midnight, fractional offsets, DST and invalid dates',()=>{
 for(const zone of ['Asia/Kolkata','Asia/Kathmandu','America/New_York','Australia/Adelaide']){
  for(const at of [0,Date.parse('2025-07-01T18:31:03Z'),Date.parse('2025-03-09T07:30:00Z')]){
   assert.equal(parseStory(storyInput(at,zone),zone),at)
  }
 }
 assert.equal(parseStory('2025-01-01T00:01','Asia/Kolkata'),Date.parse('2024-12-31T18:31Z'))
 assert.ok(Number.isNaN(parseStory('2025-03-09T02:30','America/New_York')))
 assert.ok(Number.isNaN(parseStory('2025-02-29T00:00','Asia/Kolkata')))
})
