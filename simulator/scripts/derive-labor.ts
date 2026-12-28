// Derives who the health sector pays, by kind of work, from BLS OEWS May 2023.
//
//   npm run sim:derive:labor      # reads references/ (git-ignored), writes simulator/data/labor.json
//
// Output: for each provider sector, jobs and annual wages ($ millions) in six groups, the same for
// general hospitals and for doctors' offices alone, and the average pay of the occupations that
// src/basics.ts needs by the minute.
// Wages exclude benefits and exclude the income of self-employed owners (many physicians
// and dentists), which OEWS does not cover. The finance module adds both back explicitly.
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import ExcelJS from 'exceljs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR = join(root, 'references', 'bls2023', 'oesm23in4');
const OUT = join(root, 'simulator', 'data', 'labor.json');

/** Sector -> NAICS codes in the 4-digit (nat4d) or 5/6-digit (nat5d_6d) files. */
const SECTORS: Record<string, { file: '4d' | '5d'; naics: string[] }> = {
  hospital: { file: '4d', naics: ['622100', '622200', '622300'] },
  physician: { file: '4d', naics: ['621100', '621400', '621500'] },
  dental: { file: '4d', naics: ['621200'] },
  otherProf: { file: '4d', naics: ['621300'] },
  homeHealth: { file: '4d', naics: ['621600'] },
  nursing: { file: '4d', naics: ['623100', '623300'] },
  otherCare: { file: '4d', naics: ['623200', '621900'] },
  drugMakers: { file: '4d', naics: ['325400'] },
  healthInsurers: { file: '5d', naics: ['524114'] },
};
/** Parts of two sectors, for the hours of work behind one day in a hospital and one visit. */
const PLACES: typeof SECTORS = {
  generalHospitals: { file: '4d', naics: ['622100'] },
  doctorsOffices: { file: '4d', naics: ['621100'] },
};

type Group = 'physicians' | 'nurses' | 'otherClinical' | 'aides' | 'admin' | 'otherStaff';
const GROUPS: Group[] = ['physicians', 'nurses', 'otherClinical', 'aides', 'admin', 'otherStaff'];

/** Whole SOC major groups that map to one bucket. 29-0000 is split below. */
const MAJOR: Record<string, Group> = {
  '11-0000': 'admin',
  '13-0000': 'admin',
  '15-0000': 'admin',
  '23-0000': 'admin',
  '27-0000': 'admin',
  '41-0000': 'admin',
  '43-0000': 'admin',
  '19-0000': 'otherClinical',
  '21-0000': 'otherClinical',
  '31-0000': 'aides',
  '39-0000': 'aides',
  '17-0000': 'otherStaff',
  '25-0000': 'otherStaff',
  '33-0000': 'otherStaff',
  '35-0000': 'otherStaff',
  '37-0000': 'otherStaff',
  '45-0000': 'otherStaff',
  '47-0000': 'otherStaff',
  '49-0000': 'otherStaff',
  '51-0000': 'otherStaff',
  '53-0000': 'otherStaff',
};

/**
 * "Broad" occupations pulled out of 29-0000 (healthcare practitioners). The broad rows are
 * used because BLS suppresses many detailed specialties inside hospitals.
 */
const BROAD: Record<string, Group> = {
  '29-1020': 'physicians', // dentists
  '29-1210': 'physicians',
  '29-1240': 'physicians', // surgeons
  '29-1140': 'nurses', // registered nurses
  '29-1150': 'nurses', // nurse anesthetists
  '29-1160': 'nurses', // nurse midwives
  '29-1170': 'nurses', // nurse practitioners
  '29-2060': 'nurses', // licensed practical nurses
  '29-2070': 'admin', // medical records specialists
  '29-9020': 'admin', // health information technologists
};

/**
 * Occupations at work in one operation, scan or day on a ward. Their pay is averaged over
 * hospitals and doctors' offices.
 */
const ROLES: Record<string, string> = {
  orthopedist: '29-1242',
  surgeon: '29-1249',
  eyeSurgeon: '29-1241',
  obstetrician: '29-1218',
  radiologist: '29-1224',
  anesthesiologist: '29-1211',
  emergencyDoctor: '29-1214',
  internist: '29-1216',
  familyDoctor: '29-1215',
  otherDoctor: '29-1229',
  nursePractitioner: '29-1171',
  physicianAssistant: '29-1071',
  nurseAnesthetist: '29-1151',
  midwife: '29-1161',
  nurse: '29-1141',
  practicalNurse: '29-2061',
  aide: '31-1131',
  medicalAssistant: '31-9092',
  surgicalTechnologist: '29-2055',
  imagingTechnologist: '29-2034',
  scannerTechnologist: '29-2035',
  labTechnologist: '29-2010',
  bloodDrawer: '31-9097',
  pharmacist: '29-1051',
  therapist: '29-1123',
  equipmentPreparer: '31-9093',
  scheduler: '43-6013',
  biller: '43-3021',
};

interface Tally {
  jobs: number;
  wages: number;
}
const empty = (): Record<Group, Tally> =>
  Object.fromEntries(GROUPS.map((g) => [g, { jobs: 0, wages: 0 }])) as Record<Group, Tally>;

async function readFile(
  name: string,
): Promise<{ get: (row: number, col: string) => string; rows: number }> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(join(DIR, name));
  const ws = wb.worksheets[0]!;
  const header = new Map<string, number>();
  ws.getRow(1).eachCell((c, i) => header.set(String(c.value).toUpperCase(), i));
  return {
    rows: ws.rowCount,
    get: (row, col) => String(ws.getRow(row).getCell(header.get(col)!).value ?? ''),
  };
}

const files = {
  '4d': await readFile('nat4d_M2023_dl.xlsx'),
  '5d': await readFile('nat5d_6d_M2023_dl.xlsx'),
};

type Row = Record<Group, Tally> & { total: Tally };
const result: Record<string, Row> = {};
const roles = Object.fromEntries(
  Object.keys(ROLES).map((role) => [role, { jobs: 0, wages: 0 }]),
) as Record<string, Tally>;
const roleOf = new Map(Object.entries(ROLES).map(([role, code]) => [code, role]));
for (const [sector, spec] of Object.entries({ ...SECTORS, ...PLACES })) {
  const groups = empty();
  const practitioners: Tally = { jobs: 0, wages: 0 };
  const carved: Tally = { jobs: 0, wages: 0 };
  const total: Tally = { jobs: 0, wages: 0 };
  const f = files[spec.file];
  for (let r = 2; r <= f.rows; r++) {
    if (!spec.naics.includes(f.get(r, 'NAICS'))) continue;
    const jobs = Number(f.get(r, 'TOT_EMP'));
    const mean = Number(f.get(r, 'A_MEAN'));
    if (!Number.isFinite(jobs) || !Number.isFinite(mean) || !jobs || !mean) continue; // suppressed
    const code = f.get(r, 'OCC_CODE');
    const kind = f.get(r, 'O_GROUP');
    const add = (t: Tally): void => {
      t.jobs += jobs;
      t.wages += (jobs * mean) / 1e6;
    };
    if (kind === 'total') add(total);
    else if (kind === 'major') {
      if (code === '29-0000') add(practitioners);
      else if (MAJOR[code]) add(groups[MAJOR[code]]);
    } else if (kind === 'broad' && BROAD[code]) {
      add(groups[BROAD[code]]);
      add(carved);
    }
    // One lab occupation is listed twice, as a broad and as a detailed one. The detailed row counts.
    const role = roleOf.get(code);
    if (role && kind === 'detailed' && (sector === 'hospital' || sector === 'physician'))
      add(roles[role]!);
  }
  // Whatever practitioners remain (therapists, technologists, pharmacists...) are other clinical.
  groups.otherClinical.jobs += Math.max(0, practitioners.jobs - carved.jobs);
  groups.otherClinical.wages += Math.max(0, practitioners.wages - carved.wages);
  const round = (t: Tally): Tally => ({ jobs: Math.round(t.jobs), wages: Math.round(t.wages) });
  result[sector] = {
    ...(Object.fromEntries(GROUPS.map((g) => [g, round(groups[g])])) as Record<Group, Tally>),
    total: round(total),
  };
}

const only = (list: object): Record<string, Row> =>
  Object.fromEntries(Object.entries(result).filter(([name]) => name in list));

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(
  OUT,
  JSON.stringify(
    {
      _generated: 'by simulator/scripts/derive-labor.ts from BLS OEWS May 2023. Do not hand-edit.',
      source: 'bls-oews',
      unit: 'jobs; wages in $ millions (before benefits, employees only)',
      sectors: only(SECTORS),
      places: only(PLACES),
      _pay: 'Average pay in hospitals and doctors\u2019 offices together, $ a year before benefits.',
      pay: Object.fromEntries(
        Object.entries(roles).map(([role, t]) => [role, Math.round((1e6 * t.wages) / t.jobs)]),
      ),
    },
    null,
    2,
  ) + '\n',
);
for (const [s, g] of Object.entries(result)) {
  const parts = GROUPS.map((k) => `${k} ${(g[k].wages / 1000).toFixed(1)}`).join('  ');
  console.log(
    `${s.padEnd(15)} jobs ${(g.total.jobs / 1e6).toFixed(2)}M  $${(g.total.wages / 1000).toFixed(1)}B | ${parts}`,
  );
}
