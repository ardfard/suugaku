const LABELS: Record<string, string> = {
  'kangaroo-pre-ecolier': 'Kangaroo Pre-Ecolier',
  'kangaroo-ecolier': 'Kangaroo Ecolier',
  'kangaroo-benjamin': 'Kangaroo Benjamin',
  'kangaroo-cadet': 'Kangaroo Cadet',
  'kangaroo-junior': 'Kangaroo Junior',
  'kangaroo-student': 'Kangaroo Student',
  kmnr: 'KMNR',
  sasmo: 'SASMO',
  hkimo: 'HKIMO',
  seamo: 'SEAMO',
  imso: 'IMSO',
  'osn-sd': 'OSN SD',
  'osn-smp': 'OSN SMP',
  'osn-sma': 'OSN SMA',
  amc8: 'AMC 8',
  amc10: 'AMC 10',
  amc12: 'AMC 12',
  aime: 'AIME',
  imo: 'IMO',
}

export function competitionLabel(id: string): string {
  return LABELS[id] ?? id
}
