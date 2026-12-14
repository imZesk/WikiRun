// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
import { Link } from "react-router"
import { Check } from "koala-icons"

import { Section, SectionContainer } from "@/components/ui/section"
import {
  SectionHeader,
  SectionHeaderText,
  SectionHeaderHeading,
  SectionHeaderDescription,
  SectionHeaderActions,
} from "@/components/ui/section-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"

const REASSURANCE = ["Free forever plan", "No credit card required"]

export function CtaSection7() {
  return (
    <Section>
      <SectionContainer>
        <SectionHeader align="center" size="lg" className="mx-auto max-w-3xl">
          <SectionHeaderText>
            <Badge variant="info" dot pill>
              Ready when you are
            </Badge>
            <SectionHeaderHeading>Build interfaces people remember</SectionHeaderHeading>
            <SectionHeaderDescription>
              Everything you need to design and ship a polished, accessible product, in one system.
            </SectionHeaderDescription>
          </SectionHeaderText>
          <SectionHeaderActions>
            <Button asChild>
              <Link to="#">Start for free</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="#">Read the docs</Link>
            </Button>
          </SectionHeaderActions>
          <ul className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
            {REASSURANCE.map((point) => (
              <li key={point} className="flex items-center gap-2">
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-foreground/5 text-foreground">
                  <Check weight="bold" className="size-3" />
                </span>
                {point}
              </li>
            ))}
          </ul>
        </SectionHeader>
      </SectionContainer>
    </Section>
  )
}
