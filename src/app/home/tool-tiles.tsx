import { FileText, ShieldCheck } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import { CATEGORIES, TOOLS, type Tool } from '../tools.ts';
import { Limb, Perched } from './branch.tsx';
import { Ground } from './ground.tsx';
import { CompressArt, ConvertArt, HiddenArt, MergeArt, SignArt } from './tile-art.tsx';
import { TOOL_ICONS } from './tool-icons.ts';
import './tool-tiles.css';
import { useMovingPictures } from './use-moving-pictures.ts';

/** The tools with a tile of their own, in this order. The rest are in rows below. */
const TILES: readonly { path: string; art: ReactNode }[] = [
  { path: '', art: <ConvertArt /> },
  { path: 'compress', art: <CompressArt /> },
  { path: 'merge', art: <MergeArt /> },
  { path: 'sign', art: <SignArt /> },
  { path: 'metadata', art: <HiddenArt /> },
];

export function ToolTiles() {
  const tiles = useRef<HTMLUListElement>(null);
  useMovingPictures(tiles);
  const rest = TOOLS.filter((tool) => !TILES.some(({ path }) => path === tool.path));
  return (
    <Ground id="tools-heading" color="png" pattern="checks">
      <div className="ground-head">
        <h2 id="tools-heading">
          <span className="block">{TOOLS.length} tools.</span>{' '}
          <span className="block">No uploads.</span>
        </h2>
        <p className="flex items-center gap-2">
          <ShieldCheck className="size-6 shrink-0" aria-hidden="true" />
          Private, on your device
        </p>
      </div>
      <div className="pip-corner seat">
        <Perched
          pattern="checks"
          pose={{
            leftX: -0.9,
            leftY: 0.5,
            rightX: -0.6,
            rightY: 0.8,
            headTilt: -5,
            headY: 5,
            smile: 24,
          }}
        />
        <Limb />
      </div>
      <ul className="tiles" ref={tiles}>
        {TILES.map(({ path, art }) => {
          const tool = TOOLS.find((each) => each.path === path);
          return (
            tool !== undefined && (
              <li key={path} data-tile={path || 'convert'} data-category={tool.category}>
                <ToolLink tool={tool} className="tile">
                  <span className="tile-text">
                    <span className="tile-name">{tool.name}</span>
                    <span>{tool.about}</span>
                  </span>
                  {art}
                </ToolLink>
              </li>
            )
          );
        })}
      </ul>
      <div className="tool-rows">
        {CATEGORIES.map((category) => (
          <div key={category}>
            <h3 id={`tools-${category}`}>{category}</h3>
            <ul aria-labelledby={`tools-${category}`}>
              {rest
                .filter((tool) => tool.category === category)
                .map((tool) => {
                  const Icon = TOOL_ICONS[tool.path] ?? FileText;
                  return (
                    <li key={tool.path}>
                      <ToolLink tool={tool}>
                        <Icon className="size-5 shrink-0" aria-hidden="true" />
                        {tool.name}
                      </ToolLink>
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}
      </div>
    </Ground>
  );
}

function ToolLink({
  tool,
  className = '',
  children,
}: {
  tool: Tool;
  className?: string;
  children: ReactNode;
}) {
  const classes = `focus-ring ${className}`;
  // The image converter is this page, so its tile goes back up to it.
  return tool.path === '' ? (
    <a href="#drop-heading" className={classes}>
      {children}
    </a>
  ) : (
    <Link to={`/${tool.path}`} className={classes}>
      {children}
    </Link>
  );
}
