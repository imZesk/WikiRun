// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
import { Section, SectionContainer } from "@/components/ui/section"
import {
  SectionHeader,
  SectionHeaderText,
  SectionHeaderHeading,
  SectionHeaderDescription,
} from "@/components/ui/section-header"
import { Badge } from "@/components/ui/badge"
import { Stat, StatValue, StatLabel } from "@/components/ui/stat"

const METRICS = [
  { value: "95", label: "React components" },
  { value: "260+", label: "Variants & recipes" },
  { value: "4", label: "Themes" },
  { value: "100%", label: "TypeScript" },
]

export function StatsSection1() {
  return (
    <Section>
      <SectionContainer>
        <SectionHeader align="center">
          <SectionHeaderText>
            <Badge variant="info" dot pill>
              In the box
            </Badge>
            <SectionHeaderHeading>The whole library, counted</SectionHeaderHeading>
            <SectionHeaderDescription>
              Every component, theme, and recipe you get on install, banded onto one segmented
              surface.
            </SectionHeaderDescription>
          </SectionHeaderText>
        </SectionHeader>

        <div className="grid grid-cols-2 gap-px bg-border lg:grid-cols-4">
          {METRICS.map((metric) => (
            <Stat
              key={metric.label}
              density="comfortable"
              className="items-center gap-1.5 rounded-none border-0 ring-0 bg-background p-8 text-center shadow-none"
            >
              <StatValue countUp className="text-3xl sm:text-4xl">
                {metric.value}
              </StatValue>
              <StatLabel>{metric.label}</StatLabel>
            </Stat>
          ))}
        </div>
      </SectionContainer>
    </Section>
  )
}
