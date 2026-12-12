// The font switcher: a word in the top bar that opens the six pairings, each set in its own sans.
// Choosing leaves the menu open, so you can click (or arrow and press Enter) down the list and watch the page change.
import { ChevronDown } from "lucide-react";
import { DropdownMenu as Menu } from "radix-ui";
import { PAIRINGS, type Pairing } from "./fonts";

export function FontMenu({ font, onChange }: { font: Pairing; onChange: (id: string) => void }) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger className="ds-link" aria-label={`Fonts: ${font.name}`}>
        <span className="max-sm:hidden">{font.name}</span><span className="sm:hidden">Aa</span><ChevronDown className="max-sm:!hidden" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="ds-fontmenu" align="end" sideOffset={12} collisionPadding={12}>
          <Menu.RadioGroup value={font.id} onValueChange={onChange}>
            {PAIRINGS.map((p) => (
              <Menu.RadioItem key={p.id} value={p.id} onSelect={(e) => e.preventDefault()}>
                <b style={{ fontFamily: p.uiStack }}>{p.name}</b>
                <span><span style={{ fontFamily: p.serifStack }}>{p.serif}</span>, <span style={{ fontFamily: p.monoStack }}>{p.mono}</span></span>
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
