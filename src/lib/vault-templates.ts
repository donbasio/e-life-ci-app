import type { VaultCategory } from './types'

export interface TemplateField { label: string; is_secret?: boolean }

/**
 * Champs proposés à la création d'un bloc d'accès, par catégorie.
 * Tout reste modifiable : on peut ajouter, renommer ou supprimer des champs.
 */
export const VAULT_TEMPLATES: Record<VaultCategory, { title: string; fields: TemplateField[] }> = {
  loxone: {
    title: 'Miniserver Loxone',
    fields: [
      { label: 'N° de série du Miniserver' }, { label: 'IP locale' }, { label: 'URL externe (dns.loxonecloud.com/…)' },
      { label: 'Identifiant admin' }, { label: 'Mot de passe admin', is_secret: true },
      { label: 'Identifiant utilisateur client' }, { label: 'Mot de passe client', is_secret: true },
      { label: 'Version Loxone Config' }
    ]
  },
  home_assistant: {
    title: 'Home Assistant',
    fields: [
      { label: 'Matériel hôte (Raspberry Pi, Mini-PC Proxmox, HA Green/Yellow)' }, { label: 'IP locale' },
      { label: 'URL d’accès distant (Nabu Casa / tunnel Cloudflare)' }, { label: 'Identifiant admin' },
      { label: 'Mot de passe admin', is_secret: true }, { label: 'Comptes utilisateurs' },
      { label: 'Broker MQTT — identifiant' }, { label: 'Broker MQTT — mot de passe', is_secret: true },
      { label: 'Zigbee2MQTT — clé réseau', is_secret: true }
    ]
  },
  tuya: {
    title: 'Compte Tuya / Smart Life',
    fields: [
      { label: 'Email / téléphone du compte principal' }, { label: 'Mot de passe', is_secret: true },
      { label: 'Compte développeur IoT Platform — Access ID' }, { label: 'Access Secret', is_secret: true },
      { label: 'Passerelles Zigbee / Wi-Fi associées' }
    ]
  },
  autre: {
    title: 'Autre écosystème',
    fields: [{ label: 'URL / application' }, { label: 'Identifiant' }, { label: 'Mot de passe', is_secret: true }, { label: 'Notes techniques' }]
  },
  reseau: {
    title: 'Réseau & Wi-Fi',
    fields: [
      { label: 'Routeur / pare-feu (modèle)' }, { label: 'IP passerelle' }, { label: 'Identifiant interface admin' },
      { label: 'Mot de passe interface admin', is_secret: true }, { label: 'SSID principal' }, { label: 'Clé WPA principale', is_secret: true },
      { label: 'SSID IoT dédié' }, { label: 'Clé WPA IoT', is_secret: true }, { label: 'SSID invités' }, { label: 'Clé WPA invités', is_secret: true }
    ]
  },
  video: {
    title: 'Vidéosurveillance & contrôle d’accès',
    fields: [
      { label: 'Équipement (NVR / caméra / interphone vidéo)' }, { label: 'IP' }, { label: 'Port' }, { label: 'Identifiant' },
      { label: 'Mot de passe', is_secret: true }, { label: 'Compte cloud P2P' }, { label: 'Mot de passe cloud P2P', is_secret: true }
    ]
  },
  energie: {
    title: 'Énergie & CVC',
    fields: [
      { label: 'Équipement (onduleur, compteur Modbus, passerelle clim / DALI)' }, { label: 'IP' }, { label: 'Identifiant' },
      { label: 'Mot de passe', is_secret: true }, { label: 'Notes techniques' }
    ]
  }
}
