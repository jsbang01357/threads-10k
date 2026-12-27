import { mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { version } from '../web/sdk.mjs';
import pkg from './package.json' with { type: 'json' };
if (version !== pkg.version) throw Error('SDK version mismatch');
const path = p => new URL(p, import.meta.url);
mkdirSync(path('dist/'),{recursive:true});
for (const f of ['sdk','analytics','credit','coach','harvest','cards','mock','sample','graph']) {
  copyFileSync(path('../web/'+f+'.mjs'),path('dist/'+f+'.mjs'));
}
copyFileSync(path(existsSync(path('../LICENSE'))?'../LICENSE':'../fork/LICENSE'),path('LICENSE'));
