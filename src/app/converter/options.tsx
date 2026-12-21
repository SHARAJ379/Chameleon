import { useId, type CSSProperties, type ReactNode } from 'react';
import { OUTPUTS } from '@/engine/registry.ts';
import { useAppearance } from '@/ui/appearance.ts';
import { useConverter, type Settings } from './store.ts';

export function Options() {
  const format = useAppearance((state) => state.skin);
  const settings = useConverter((state) => state.settings);
  const change = useConverter((state) => state.change);
  const busy = useConverter((state) => state.busy);
  const { hasQuality } = OUTPUTS[format];
  const { targetBytes, resize } = settings;

  return (
    <fieldset disabled={busy} className="grid gap-x-10 gap-y-6 md:grid-cols-2 xl:grid-cols-3">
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
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col items-stretch gap-4 border-t-2 border-border pt-4">
      <h3 className="font-display text-xl font-bold">{title}</h3>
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
