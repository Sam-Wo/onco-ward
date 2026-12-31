// Ward-round-complete recap - the finale roster. When every case is closed, the ride home lands here
// before the campaign summary: a card per patient (face, cancer, the modality that worked, and where
// they're headed home to), so finishing pays off the whole arc - emotionally (all eight, going home)
// and as a learning recap (patient -> cancer -> mechanism). Reads State + CAMPAIGN; mutates nothing.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button } from '../ui/widgets'
import { CAMPAIGN } from '../data/campaign'
import { Audio } from '../systems/audio'
import { t, type I18nKey } from '../i18n'

// case id -> the patient's bust portrait (all loaded in Boot ART_MAP)
const PORTRAIT: Record<string, string> = {
  her2_breast: 'portrait_dana',
  bcell_all: 'portrait_milo',
  melanoma_checkpoint: 'portrait_sofia',
  crc_hcc: 'portrait_arun',
  nen_sstr: 'portrait_greta',
  sarcoma_surgery: 'portrait_mara',
  pancreatic_rt: 'portrait_tomas',
  cml_tki: 'portrait_ravi',
  lymphoma_bite: 'portrait_nadia',
}

interface RecapLaunch {
  returnScene?: string // where "Continue" goes (default: the TumorBoard campaign summary)
  returnData?: object
}

export default class WardRoundScene extends Phaser.Scene {
  constructor() {
    super('WardRound')
  }

  create(data?: RecapLaunch): void {
    const launch = data ?? {}
    this.cameras.main.fadeIn(320, 0, 0, 0)
    Audio.theme({ loop: true }) // the finale roster is the emotional payoff - the full piano leitmotif blooms here

    // warm dawn ground
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, 150, PAL.panel, 0.35).setOrigin(0)

    this.add.text(GAME_W / 2, 30, t('recap.title'), { fontFamily: FONT, fontSize: '22px', color: css(PAL.good) }).setOrigin(0.5)
    this.add.text(GAME_W / 2, 56, t('recap.subtitle'), { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setOrigin(0.5)

    // Two-row roster, sized to the roster count (4 wide for 8 cases, 5 wide for 9) so it always fits the
    // band between the header and the Continue button without overflowing.
    const cols = Math.ceil(CAMPAIGN.length / 2)
    const gap = 8
    const cw = Math.floor((GAME_W - 44 - (cols - 1) * gap) / cols)
    const ch = 150
    const left = (GAME_W - (cols * cw + (cols - 1) * gap)) / 2
    const top = 84
    CAMPAIGN.forEach((c, i) => {
      const col = i % cols
      const row = Math.floor(i / cols)
      const x = left + col * (cw + gap)
      const y = top + row * (ch + 14)
      this.buildCard(x, y, cw, ch, c, i)
    })

    new Button(this, {
      x: GAME_W / 2,
      y: 476,
      w: 240,
      h: 44,
      label: t('recap.continue'),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => {
        Audio.stopTheme() // release the leitmotif as we leave the roster
        this.scene.start(launch.returnScene ?? 'TumorBoard', launch.returnData)
      },
    })
  }

  private buildCard(x: number, y: number, w: number, h: number, c: (typeof CAMPAIGN)[number], i: number): void {
    const g = this.add.container(x, y).setAlpha(0)
    const bg = this.add.rectangle(0, 0, w, h, PAL.panel, 0.95).setOrigin(0).setStrokeStyle(1.5, c.color)
    g.add(bg)

    // portrait, framed
    const fx = 12
    const fy = 14
    const fw = 54
    const fh = 60
    g.add(this.add.rectangle(fx, fy, fw, fh, PAL.ink, 0.32).setOrigin(0).setStrokeStyle(1, PAL.line))
    const key = PORTRAIT[c.id]
    if (key && this.textures.exists(key)) {
      const img = this.add.image(fx + fw / 2, fy + fh / 2, key)
      const sc = Math.min((fw - 6) / img.width, (fh - 4) / img.height)
      img.setScale(sc)
      g.add(img)
    }

    // name + cancer
    g.add(this.add.text(74, 14, c.patient, { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }))
    const titleTxt = this.add.text(74, 31, c.title, { fontFamily: FONT, fontSize: '9px', color: css(PAL.muted), wordWrap: { width: w - 82 }, lineSpacing: 1 })
    g.add(titleTxt)

    // modality chip (the treatment that worked - the learning recap), shrunk cleanly if wide (e.g. "Checkpoint -> mRNA Vaccine")
    const chipY = Math.max(56, 31 + titleTxt.height + 5)
    const chip = this.add.text(74, chipY, c.modality, { fontFamily: FONT, fontSize: '8.5px', color: css(PAL.ink), backgroundColor: css(c.color) }).setPadding(4, 2, 4, 2)
    if (chip.width > w - 82) chip.setScale((w - 82) / chip.width, 1)
    g.add(chip)

    // where they're headed home to
    const homeY = Math.max(86, chipY + 22)
    g.add(
      this.add.text(10, homeY, t(`recap.home.${c.id}` as I18nKey), {
        fontFamily: FONT,
        fontSize: '10px',
        color: css(PAL.cream),
        fontStyle: 'italic',
        wordWrap: { width: w - 20 },
        lineSpacing: 1,
      }),
    )

    // discharged tag
    g.add(this.add.circle(18, h - 22, 4, PAL.good))
    g.add(this.add.text(28, h - 28, `✓ ${t('recap.discharged')}`, { fontFamily: FONT, fontSize: '10px', color: css(PAL.good) }))

    // staggered "roll call" reveal
    g.setY(y + 10)
    this.tweens.add({ targets: g, alpha: 1, y, duration: 360, delay: 120 + i * 90, ease: 'Sine.out' })
  }
}
