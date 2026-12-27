import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  escapeCsvCell,
  generateTripCsv,
  generateTripXlsx,
  sanitizeSpreadsheetText
} from '../lib/export';
import type { TripDetailDTO } from '../lib/types';

function makeTripDetailFixture(): TripDetailDTO {
  return {
    id: 'trip-1',
    name: 'Viaje Test',
    startDate: '2026-01-10',
    endDate: '2026-01-20',
    baseCurrency: 'ARS',
    allowedCurrencies: ['ARS', 'USD'],
    arsRateSource: 'bolsa',
    fixedFxRates: {},
    requireReceiverConfirm: true,
    budgetPerPerson: null,
    status: 'ACTIVE',
    closedAt: null,
    createdAt: '2026-01-01T12:00:00.000Z',
    myUserId: 'u1',
    myMemberId: 'm1',
    myRole: 'ADMIN',
    members: [],
    categories: [],
    expenses: [
      {
        id: 'e1',
        tripId: 'trip-1',
        clientId: null,
        settlementId: null,
        title: '=CMD|\' /C calc\'!A0',
        categoryId: 'c1',
        categoryName: '+SUM(1,2)',
        categoryIcon: 'utensils',
        categoryColor: '#4B5842',
        location: '@evil',
        notes: '-1+1, "quoted"',
        amount: 1234.5,
        currency: 'ARS',
        fxRateToBase: 1,
        baseAmount: 1234.5,
        fxSource: 'IDENTITY',
        splitType: 'EQUAL',
        occurredAt: '2026-01-11T15:00:00.000Z',
        createdAt: '2026-01-11T15:00:00.000Z',
        updatedAt: '2026-01-11T15:00:00.000Z',
        createdById: 'u1',
        createdByName: 'Ana',
        isPreTrip: false,
        payers: [{ memberId: 'm1', displayName: '\tMalicious', amount: 1234.5, baseAmount: 1234.5 }],
        splits: [{ memberId: 'm1', displayName: '\tMalicious', amount: 1234.5, baseAmount: 1234.5, percentage: null, shares: null }]
      }
    ],
    settlements: [],
    directTransfers: [],
    invitations: [],
    inviteLinks: [],
    auditLogs: [],
    openNets: [],
    totalNets: [
      {
        memberId: 'm1',
        displayName: '@attacker',
        status: 'ACTIVE',
        avatarUrl: null,
        avatarType: null,
        avatarValue: null,
        paidBase: 1234.5,
        consumedBase: 1500,
        transfersOutBase: 0,
        transfersInBase: 0,
        netBase: -265.5,
        effectivePaymentDetails: null,
        effectivePaymentTitle: null,
        effectivePaymentEmoji: null
      }
    ],
    openBeforeEdges: [],
    openAfterEdges: [],
    totalSpentBase: 1234.5,
    unconsolidatedExpenseCount: 1,
    unconfirmedTransfersCount: 0,
    canCloseTrip: false,
    myPaymentProfiles: []
  };
}

describe('spreadsheet export hardening', () => {
  it('prefixes formula-trigger characters on text values', () => {
    expect(sanitizeSpreadsheetText('=1+1')).toBe("'=1+1");
    expect(sanitizeSpreadsheetText('+cmd')).toBe("'+cmd");
    expect(sanitizeSpreadsheetText('-cmd')).toBe("'-cmd");
    expect(sanitizeSpreadsheetText('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(sanitizeSpreadsheetText('\t=1+1')).toBe("'\t=1+1");
    expect(sanitizeSpreadsheetText('\r=1+1')).toBe("'\r=1+1");
    expect(sanitizeSpreadsheetText('Cena en Bariloche')).toBe('Cena en Bariloche');
  });

  it('preserves numeric values without adding quotes or apostrophes in CSV', () => {
    expect(escapeCsvCell(-265.5)).toBe('-265.5');
    expect(escapeCsvCell(0)).toBe('0');
    expect(escapeCsvCell(1234.5)).toBe('1234.5');
    expect(escapeCsvCell('=1+1')).toBe("'=1+1");
    expect(escapeCsvCell('=1,2')).toBe('"\'=1,2"');
  });

  it('neutralizes formulas in CSV output while keeping numeric amounts untouched', () => {
    const csv = generateTripCsv(makeTripDetailFixture());
    expect(csv).toContain("'=CMD|' /C calc'!A0");
    expect(csv).toContain("'+SUM(1,2)");
    expect(csv).toContain("'@evil");
    expect(csv).toContain('"\'-1+1, ""quoted"""');
    expect(csv).toContain(',1234.5,ARS,1,1234.5,');
  });

  it('neutralizes formulas in XLSX text cells while preserving negative numbers', async () => {
    const buffer = await generateTripXlsx(makeTripDetailFixture());
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);

    const gastosSheet = workbook.getWorksheet('Gastos')!;
    const gastoRow = gastosSheet.getRow(2);
    expect(gastoRow.getCell(4).value).toBe("'=CMD|' /C calc'!A0");
    expect(gastoRow.getCell(5).value).toBe("'+SUM(1,2)");
    expect(gastoRow.getCell(12).value).toBe("'@evil");
    expect(gastoRow.getCell(13).value).toBe('\'-1+1, "quoted"');
    expect(gastoRow.getCell(7).value).toBe(1234.5);

    const netosSheet = workbook.getWorksheet('Saldos Netos')!;
    const netoRow = netosSheet.getRow(2);
    expect(netoRow.getCell(1).value).toBe("'@attacker");
    expect(netoRow.getCell(7).value).toBe(-265.5);
  });
});
