import { SIGNAL_URL } from '@/lib/supervision'

/** Textes d'installation prêts à copier (la clé est insérée quand elle vient d'être générée) */
export function setupTexts(token: string) {
  const origin = new URL(SIGNAL_URL).origin
  const path = new URL(SIGNAL_URL).pathname
  return {
    testUrl: `${SIGNAL_URL}?t=${token}&type=heartbeat`,
    haSecrets: `# secrets.yaml (Home Assistant)\nelife_token: "${token}"`,
    haConfig: `# configuration.yaml (Home Assistant)
rest_command:
  elife_signal:
    url: "${SIGNAL_URL}"
    method: POST
    content_type: "application/json"
    headers:
      x-site-token: !secret elife_token
    payload: >
      {"type": "{{ type }}", "severity": "{{ severity | default('info') }}",
       "kind": "{{ kind | default('custom') }}", "title": "{{ title | default('') }}",
       "data": {{ data | default({}) | tojson }}}`,
    haAutomations: `# automations.yaml (Home Assistant)
- alias: "E-LIFE · signal de vie"
  trigger:
    - platform: time_pattern
      minutes: "/5"
    - platform: homeassistant
      event: start
  action:
    - service: rest_command.elife_signal
      data:
        type: heartbeat

- alias: "E-LIFE · alarme déclenchée"
  trigger:
    - platform: state
      entity_id: alarm_control_panel.maison   # ← à adapter
      to: triggered
  action:
    - service: rest_command.elife_signal
      data:
        type: event
        severity: critique
        kind: alarm
        title: "Alarme déclenchée"`,
    loxoneAddress: origin,
    loxoneHeartbeat: `${path}?t=${token}&type=heartbeat`,
    loxoneAlarm: `${path}?t=${token}&type=event&severity=critique&kind=alarm&title=Alarme%20d%C3%A9clench%C3%A9e`,
    loxoneValue: `${path}?t=${token}&type=heartbeat&name=temperature&value=<v>`
  }
}
