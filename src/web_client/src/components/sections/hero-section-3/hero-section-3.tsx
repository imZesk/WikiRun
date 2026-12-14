// Koala UI Pro · license c98dd237c192 · licensed, not for redistribution (see LICENSE)
"use client"

import {
  RotatingPlaceholderLogo,
  useLogoSwap,
  LOGO_ROTATE_SLOTS,
} from "@/components/ui/placeholder-logos"
import {
  Hero,
  HeroContent,
  HeroTitle,
  HeroHighlight,
  HeroSubtitle,
  HeroActions,
  HeroMedia,
} from "@/components/ui/hero"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"

const SPOTLIGHT_PHRASES = [
  "every decision",
  "every workflow",
  "every release",
  "every roadmap",
]

const HERO_MEDIA_IMAGE =
  "https://images.unsplash.com/photo-1719658414944-e4ba1c6a340a?q=80&w=2000&auto=format&fit=crop"

const TRUSTED_SLOTS = 6

function TrustedBy({ label }: { label?: string }) {
  const swap = useLogoSwap()
  return (
    <div className="flex w-full flex-col items-center gap-5">
      {label ? <span className="text-sm text-muted-foreground">{label}</span> : null}
      <div className="grid grid-cols-2 place-items-center gap-x-8 gap-y-4 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-center lg:justify-center">
        {Array.from({ length: Math.min(TRUSTED_SLOTS, LOGO_ROTATE_SLOTS) }, (_, i) => (
          <RotatingPlaceholderLogo key={i} index={i} swap={swap} />
        ))}
      </div>
    </div>
  )
}

export function HeroSection3() {
  return (
    <Hero>
      <HeroContent className="max-w-5xl gap-8">
        <Badge variant="orange" dot pill>
          Version 1.0 is here
        </Badge>

        <HeroTitle className="max-w-3xl leading-[1.2]">
          Bring your product into{" "}
          <HeroHighlight rotate={SPOTLIGHT_PHRASES}>every decision</HeroHighlight>
        </HeroTitle>

        <HeroSubtitle>
          The component library and design tokens behind fast-moving product teams. Ship polished,
          accessible interfaces from the very first commit.
        </HeroSubtitle>

        <HeroActions size="md">
          <Button>Start for free</Button>
          <Button variant="outline">Book a demo</Button>
        </HeroActions>

        <TrustedBy label="Trusted by teams at" />

        <HeroMedia className="mx-auto mt-6 max-w-5xl">
          {/* eslint-disable-next-line @next/next/no-img-element -- swap for next/Image */}
          <img
            src={HERO_MEDIA_IMAGE}
            alt=""
            className="aspect-video w-full rounded-2xl border border-border object-cover"
          />
        </HeroMedia>
      </HeroContent>
    </Hero>
  )
}
