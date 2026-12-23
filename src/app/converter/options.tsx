import { ChevronDown } from 'lucide-react';
import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import { OUTPUTS } from '@/engine/registry.ts';
import { cn } from '@/lib/cn.ts';
import { useAppearance } from '@/ui/appearance.ts';
import { useConverter, type Settings } from './store.ts';
import { summaryOf } from './summary.ts';

/** The settings, which fold into one row that says what they are set to. */
export function Options() {
  const format = useAppearance((state) => state.skin);
  const settings = useConverter((state) => state.settings);
  const change = useConverter((state) => state.change);
  const busy = useConverter((state) => state.busy);
  const chosen = useConverter((state) => state.settingsOpen);
  const showSettings = useConverter((state) => state.showSettings);
  // Open at first only on a large screen. Asked once, so that turning a phone, or the keyboard on its
  // screen, never folds or opens them.
  const [roomy] = useState(
    () => window.matchMedia('(min-width: 48rem) and (min-height: 35rem)').matches,
  );
  const open = chosen ?? roomy;
  const panel = useId();
  const { hasQuality } = OUTPUTS[format];
  const { targetBytes, resize } = settings;

  return (
    <div className="border-t-2 border-border">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panel}
          className="focus-ring flex w-full cursor-pointer items-center justify-between gap-4 py-3 text-left"
          onClick={() => {
            showSettings(!open);
          }}
        >
          <span className="min-w-0">
            <span className="block font-display text-xl leading-tight font-bold">
              File size and settings
            </span>
            <span className="block text-sm text-muted-foreground">
              {summaryOf({ ...settings, format })}
            </span>
          </span>
          <ChevronDown
            className={cn('size-6 shrink-0 transition-transform', open && 'rotate-180')}
            aria-hidden="true"
          />
        </button>
      </h3>
      {open && (
        <fieldset
          id={panel}
          disabled={busy}
          className="settings grid gap-x-10 gap-y-6 pt-1 pb-6 md:grid-cols-2 xl:grid-cols-3"
          onKeyUp={({ key, target }) => {
            // Browsers scroll to what Tab chooses, but Safari only to the text cursor in a field. The
            // rest of the field could be behind the Convert bar.
            if (key !== 'Tab' || !(target instanceof Element)) return;
            target.scrollIntoView({ block: 'nearest', behavior: 'instant' });
          }}
        >
          <legend className="sr-only">Conversion options</legend>

          <Group title="Size on disk">
            {hasQuality && targetBytes === null && (
              <Slider
                label="Quality"
                min={1}
                max={100}
                value={settings.quality}
                onChange={(quality) => {
                  change({ quality });
                }}
              />
            )}
            <Check
              label="Keep each file under a size"
              checked={targetBytes !== null}
              onChange={(on) => {
                change({ targetBytes: on ? 100_000 : null });
              }}
            />
            {targetBytes !== null && (
              <>
                <NumberField
                  label="Largest size in KB"
                  value={targetBytes / 1000}
                  onChange={(kb) => {
                    change({ targetBytes: Math.max(1, kb ?? 1) * 1000 });
                  }}
                />
                <Check
                  label="Make the picture smaller if quality isn’t enough"
                  checked={settings.allowShrink}
                  onChange={(allowShrink) => {
                    change({ allowShrink });
                  }}
                />
              </>
            )}
          </Group>

          <Group title="Dimensions">
            <Select
              label="Resize"
              value={resize.mode}
              options={[
                ['none', 'Keep the same'],
                ['percent', 'By percent'],
                ['pixels', 'By pixels'],
              ]}
              onChange={(mode) => {
                change({
                  resize:
                    mode === 'percent'
                      ? { mode, percent: 50 }
                      : mode === 'pixels'
                        ? { mode, width: 1200, height: null, stretch: false }
                        : { mode: 'none' },
                });
              }}
            />
            {resize.mode === 'percent' && (
              <NumberField
                label="Percent"
                value={resize.percent}
                onChange={(percent) => {
                  change({ resize: { ...resize, percent: Math.max(1, percent ?? 1) } });
                }}
              />
            )}
            {resize.mode === 'pixels' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  {(['width', 'height'] as const).map((side) => (
                    <NumberField
                      key={side}
                      label={side === 'width' ? 'Width' : 'Height'}
                      value={resize[side]}
                      placeholder="auto"
                      onChange={(value) => {
                        change({
                          resize: { ...resize, [side]: value === null ? null : Math.max(1, value) },
                        });
                      }}
                    />
                  ))}
                </div>
                <Check
                  label="Stretch to exactly this size"
                  checked={resize.stretch}
                  onChange={(stretch) => {
                    change({ resize: { ...resize, stretch } });
                  }}
                />
              </>
            )}
          </Group>

          <Group title="Look and privacy">
            <Select
              label="Color"
              value={settings.color}
              options={[
                ['original', 'As it is'],
                ['grayscale', 'Grayscale'],
                ['black-white', 'Black and white'],
              ]}
              onChange={(color) => {
                change({ color: color as Settings['color'] });
              }}
            />
            {(['brightness', 'contrast'] as const).map((key) => (
              <Slider
                key={key}
                label={key === 'brightness' ? 'Brightness' : 'Contrast'}
                min={-100}
                max={100}
                value={settings[key]}
                onChange={(value) => {
                  change({ [key]: value });
                }}
              />
            ))}
            <Check
              label="Keep camera and location details"
              hint="Removed unless you tick this. Only works from JPG to JPG."
              checked={settings.keepMetadata}
              disabled={format !== 'jpg'}
              onChange={(keepMetadata) => {
                change({ keepMetadata });
              }}
            />
          </Group>
        </fieldset>
      )}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col items-stretch gap-4 border-t-2 border-border pt-4">
      <h4 className="font-display text-xl font-bold">{title}</h4>
      {children}
    </div>
  );
}

interface SliderProps {
  label: string;
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
}

function Slider({ label, value, onChange, ...range }: SliderProps) {
  const id = useId();
  return (
    <div>
      <div className="flex justify-between font-semibold">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id}>{value}</output>
      </div>
      <input
        {...range}
        id={id}
        type="range"
        className="slider focus-ring"
        style={
          {
            '--pct': `${String(((value - range.min) / (range.max - range.min)) * 100)}%`,
          } as CSSProperties
        }
        value={value}
        onChange={(event) => {
          onChange(event.target.valueAsNumber);
        }}
      />
    </div>
  );
}

interface CheckProps {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

function Check({ label, hint, checked, disabled = false, onChange }: CheckProps) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <input
        id={id}
        type="checkbox"
        className="check focus-ring mt-0.5"
        checked={checked}
        disabled={disabled}
        aria-describedby={hint === undefined ? undefined : `${id}-hint`}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
      />
      <div>
        <label htmlFor={id} className="font-semibold">
          {label}
        </label>
        {hint !== undefined && (
          <p id={`${id}-hint`} className="text-sm text-muted-foreground">
            {hint}
          </p>
        )}
      </div>
    </div>
  );
}

interface NumberFieldProps {
  label: string;
  value: number | null;
  placeholder?: string;
  onChange: (value: number | null) => void;
}

function NumberField({ label, value, placeholder, onChange }: NumberFieldProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      <input
        id={id}
        type="number"
        min={1}
        inputMode="numeric"
        className="field"
        placeholder={placeholder}
        value={value ?? ''}
        onChange={(event) => {
          const next = event.target.valueAsNumber;
          onChange(Number.isFinite(next) ? Math.round(next) : null);
        }}
      />
    </div>
  );
}

interface SelectProps {
  label: string;
  value: string;
  options: readonly (readonly [value: string, label: string])[];
  onChange: (value: string) => void;
}

function Select({ label, value, options, onChange }: SelectProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      <select
        id={id}
        className="field"
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      >
        {options.map(([option, text]) => (
          <option key={option} value={option}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}
