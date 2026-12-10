import { Composition } from 'remotion';
import { TestCut } from './TestCut.jsx';
import { Tour, TOUR_FRAMES } from './Tour.jsx';
import edit from './edit.json';

export const Root = () => (
  <>
    <Composition id="TestCut" component={TestCut} durationInFrames={edit.pickup + edit.beats * edit.beat} fps={edit.fps} width={1920} height={1080} />
    <Composition id="Tour" component={Tour} durationInFrames={TOUR_FRAMES} fps={edit.fps} width={1920} height={1080} />
  </>
);
