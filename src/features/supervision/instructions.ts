import { SIGNAL_URL } from '@/lib/supervision'

/**
 * Textes d'installation prêts à copier (la clé est insérée quand elle vient d'être générée).
 * Confidentialité : l'installation envoie uniquement un signal de vie, aucune donnée de la maison.
 */
export function setupTexts(token: string) {
  const origin = new URL(SIGNAL_URL).origin
  const path = new URL(SIGNAL_URL).pathname
  return {
    testUrl: `${SIGNAL_URL}?t=${token}`,
    haSecrets: `# secrets.yaml (Home Assistant)\nelife_token: "${token}"`,
    haConfig: `# configuration.yaml (Home Assistant)
rest_command:
  elife_signal:
    url: "${SIGNAL_URL}"
    method: POST
    headers:
      x-site-token: !secret elife_token`,
    haAutomations: `# automations.yaml (Home Assistant)
- alias: "E-LIFE · signal de vie"
  trigger:
    - platform: time_pattern
      minutes: "/5"
    - platform: homeassistant
      event: start
  action:
    - service: rest_command.elife_signal`,
    loxoneAddress: origin,
    loxoneHeartbeat: `${path}?t=${token}`
  }
}
