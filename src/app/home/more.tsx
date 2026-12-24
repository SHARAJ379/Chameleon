import './home.css';
import { BranchTip } from './branch.tsx';
import { Closing } from './closing.tsx';
import { Exams } from './exams.tsx';
import { HowItWorks } from './how-it-works.tsx';
import { Questions } from './questions.tsx';
import { ToolTiles } from './tool-tiles.tsx';
import { WhyNotUpload } from './why-not-upload.tsx';

/** Everything on the home page below the converter. Its own chunk, so the converter comes first. */
export function More() {
  return (
    <div className="grounds">
      <BranchTip />
      <HowItWorks />
      <ToolTiles />
      <Exams />
      <WhyNotUpload />
      <Questions />
      <Closing />
    </div>
  );
}
