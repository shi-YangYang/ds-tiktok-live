import {audioAnalyze} from './audio.mjs';
import {mediaInspect,videoExtractFrames} from './media.mjs';
import {captionImport,timelineValidate} from './timeline.mjs';
import {songPlan} from './song.mjs';
import {songCompose,storyCompose} from './compose.mjs';
const commands = {
  song_plan: [songPlan, 'AUDIO TIMED_LYRICS|--instrumental [--clip FROM TO]'],
  story_compose: [storyCompose, 'AUDIO TIMED_LYRICS|--instrumental BOARD.json NEW.html [--clip FROM TO]'],
  song_compose: [songCompose, 'AUDIO TIMED_LYRICS|--instrumental BOARD.json ART.js NEW.html [--clip FROM TO]'],
  audio_analyze: [audioAnalyze, 'AUDIO'],
  media_inspect: [mediaInspect, 'MEDIA'],
  video_extract_frames: [videoExtractFrames, 'VIDEO NEW_DIR SECOND [SECOND ...]'],
  timeline_validate: [timelineValidate, 'TIMELINE.json'],
  caption_import: [captionImport, 'CAPTIONS [DURATION_SECONDS]'],
};
const [name,...args] = process.argv.slice(2);
if (name === '--help' || !name) {
  console.log(Object.entries(commands).map(([k,v])=>k+' '+v[1]).join('\n'));
} else {
  try {
    if (!Object.hasOwn(commands,name)) throw Error('未知命令，请用 --help 查看。');
    const result = await commands[name][0](args);
    console.log(JSON.stringify(result));
    if (result?.ok === false) process.exitCode = 1;
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
