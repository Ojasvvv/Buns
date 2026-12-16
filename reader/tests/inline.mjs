import assert from 'node:assert/strict'
import {parser,withSimulation} from '../src/protocol.mjs'
const prompt='show me merge sort with a playable example for 8 3 6 1'
const incomplete=parser()('```bun\n{"v":1,"type":"algorithm_trace","title":"Merge Sort Playable Example: 8 3 6 1"}\n```\n')
assert.equal(incomplete[0].type,'fallback')
assert.deepEqual(withSimulation(incomplete,prompt,false)[0].values,[8,3,6,1])
assert.equal(withSimulation(incomplete,prompt,true),incomplete)
assert.equal(withSimulation(incomplete,'no interactive merge sort',false),incomplete)
assert.deepEqual(withSimulation(incomplete,'animate merge sort on 5, -2, 0',false)[0].values,[5,-2,0])
assert.equal(withSimulation(incomplete,'what is this?',false),incomplete)
