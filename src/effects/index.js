// 效果庫。新增效果：在這個資料夾放一個檔案，再加到下面的列表。
import popupImage from './popup-image.js';
import dust from './dust.js';
import teleport from './teleport.js';

import kamehameha from './kamehameha.js';
import gearThird from './gear-third.js';
import spiderWeb from './spider-web.js';
import fingerGun from './finger-gun.js';
import floatUp from './float-up.js';
import otherWorld from './other-world.js';
import claws from './claws.js';
import bubble from './bubble.js';
import neonMark from './neon-mark.js';
import headSquash from './head-squash.js';
import shadowClone from './shadow-clone.js';
import customShow from './custom-show.js';
import deathBall from './death-ball.js';
import spiritBomb from './spirit-bomb.js';
import mjolnir from './mjolnir.js';
import fireworks from './fireworks.js';
import auroraGate from './aurora-gate.js';
const list = [popupImage, dust, teleport, kamehameha, gearThird, spiderWeb, fingerGun, floatUp, otherWorld, claws, bubble, neonMark, headSquash, shadowClone, customShow, deathBall, spiritBomb, mjolnir, fireworks, auroraGate];
export const effects = Object.fromEntries(list.map((e) => [e.name, e]));
export default list;
