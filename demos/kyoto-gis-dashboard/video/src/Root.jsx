import { Composition } from 'remotion';
import { TestCut } from './TestCut.jsx';
import edit from './edit.json';

export const Root = () => (
  <Composition
    id="TestCut"
    component={TestCut}
    durationInFrames={edit.pickup + edit.beats * edit.beat}
    fps={edit.fps}
    width={1920}
    height={1080}
  />
);
