const LABELS: Record<string, string> = {
  'kangaroo-pre-ecolier': 'Kangaroo Pre-Ecolier',
  'kangaroo-ecolier': 'Kangaroo Ecolier',
  'kangaroo-benjamin': 'Kangaroo Benjamin',
  kmnr: 'KMNR',
  sasmo: 'SASMO',
  hkimo: 'HKIMO',
  seamo: 'SEAMO',
  imso: 'IMSO',
  'osn-sd': 'OSN SD',
}

export function competitionLabel(id: string): string {
  return LABELS[id] ?? id
}
