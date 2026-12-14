// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
import { Badge } from "@/components/ui/badge"
import { Section, SectionContainer } from "@/components/ui/section"
import {
  SectionHeader,
  SectionHeaderDescription,
  SectionHeaderHeading,
  SectionHeaderText,
} from "@/components/ui/section-header"

const FEATURES = [
  { title: "Access control", description: "Roles, SSO, and SCIM. One policy." },
  { title: "Audit trail", description: "Every change logged. Nothing lost." },
  { title: "Live sync", description: "Every edit, everywhere. Instantly." },
  { title: "Smart alerts", description: "The right signal. None of the noise." },
  { title: "Data residency", description: "US, EU, or APAC. Your data stays put." },
]

export function FeatureSection6() {
  return (
    <Section>
      <SectionContainer>
        <SectionHeader align="left">
          <SectionHeaderText>
            <Badge variant="info" dot pill>
              Built in
            </Badge>
            <SectionHeaderHeading>Everything the platform already handles</SectionHeaderHeading>
            <SectionHeaderDescription>
              Five foundations working together on every project you run, so the hard parts are
              done before you start.
            </SectionHeaderDescription>
          </SectionHeaderText>
        </SectionHeader>

        <div className="grid grid-cols-1 gap-x-8 gap-y-10 sm:grid-cols-3 lg:grid-cols-5">
          {FEATURES.map((feature) => (
            <div key={feature.title} className="relative pl-6 lg:min-h-56">
              <span aria-hidden className="absolute inset-y-0 left-0 w-px bg-border" />
              <span aria-hidden className="absolute top-0 left-0 h-8 w-0.5 bg-foreground" />
              <h3 className="text-base font-semibold text-balance text-foreground">
                {feature.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-pretty text-muted-foreground">
                {feature.description}
              </p>
            </div>
          ))}
        </div>
      </SectionContainer>
    </Section>
  )
}
