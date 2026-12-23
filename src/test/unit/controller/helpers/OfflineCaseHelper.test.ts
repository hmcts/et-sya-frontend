import {
  isCrossCountryTransferredCase,
  isHubLinkAvailable,
  isOfflineCase,
  isTransferredCase,
  offlineCaseGuard,
} from '../../../../main/controllers/helpers/OfflineCaseHelper';
import { AppRequest } from '../../../../main/definitions/appRequest';
import { CaseWithId } from '../../../../main/definitions/case';
import { PageUrls } from '../../../../main/definitions/constants';
import { CaseState } from '../../../../main/definitions/definition';
import { HubLinkNames } from '../../../../main/definitions/hub';
import { mockResponse } from '../../mocks/mockResponse';

const CASE_ID = '1786637776090539';

const ecmCase = { id: CASE_ID, state: CaseState.TRANSFERRED, linkedCaseCT: 'Transferred to ECM' } as CaseWithId;
const transferredNoLink = { id: CASE_ID, state: CaseState.TRANSFERRED } as CaseWithId;
const crossCountryCase = {
  id: CASE_ID,
  state: CaseState.TRANSFERRED,
  linkedCaseCT: 'Transferred to Glasgow',
} as CaseWithId;
const acceptedCase = { id: CASE_ID, state: CaseState.ACCEPTED } as CaseWithId;

const buildRequest = (method: string, path: string, userCase?: Partial<CaseWithId>): AppRequest =>
  ({
    method,
    path,
    url: path,
    query: {},
    cookies: {},
    session: { userCase },
  } as unknown as AppRequest);

describe('OfflineCaseHelper', () => {
  describe('isOfflineCase', () => {
    it('is true for a case transferred to ECM', () => {
      expect(isOfflineCase(ecmCase)).toBe(true);
    });

    it('is true for a Transferred case with no linkedCaseCT', () => {
      expect(isOfflineCase(transferredNoLink)).toBe(true);
    });

    it('is false for a cross-country transfer', () => {
      expect(isOfflineCase(crossCountryCase)).toBe(false);
    });

    it('is false for an active case or no case', () => {
      expect(isOfflineCase(acceptedCase)).toBe(false);
      expect(isOfflineCase(undefined)).toBe(false);
    });
  });

  describe('isCrossCountryTransferredCase / isTransferredCase', () => {
    it('identifies cross-country transfers', () => {
      expect(isCrossCountryTransferredCase(crossCountryCase)).toBe(true);
      expect(isCrossCountryTransferredCase(ecmCase)).toBe(false);
      expect(isCrossCountryTransferredCase(acceptedCase)).toBe(false);
    });

    it('treats every kind of transfer as transferred', () => {
      expect(isTransferredCase(ecmCase)).toBe(true);
      expect(isTransferredCase(crossCountryCase)).toBe(true);
      expect(isTransferredCase(acceptedCase)).toBe(false);
    });
  });

  describe('isHubLinkAvailable', () => {
    it('hides action-only links for offline cases', () => {
      expect(isHubLinkAvailable(ecmCase, HubLinkNames.ContactTribunal)).toBe(false);
      expect(isHubLinkAvailable(ecmCase, HubLinkNames.YourSupport)).toBe(false);
      expect(isHubLinkAvailable(ecmCase, HubLinkNames.AboutYou)).toBe(false);
    });

    it('keeps document and case detail links for offline cases', () => {
      expect(isHubLinkAvailable(ecmCase, HubLinkNames.Et1ClaimForm)).toBe(true);
      expect(isHubLinkAvailable(ecmCase, HubLinkNames.RespondentResponse)).toBe(true);
      expect(isHubLinkAvailable(ecmCase, HubLinkNames.Documents)).toBe(true);
    });

    it('keeps every link for active cases', () => {
      expect(isHubLinkAvailable(acceptedCase, HubLinkNames.ContactTribunal)).toBe(true);
    });
  });

  describe('offlineCaseGuard', () => {
    it('lets requests through for an active case', () => {
      const res = mockResponse();
      const next = jest.fn();
      offlineCaseGuard(buildRequest('POST', PageUrls.CONTACT_THE_TRIBUNAL, acceptedCase), res, next);
      expect(next).toHaveBeenCalled();
      expect(res.redirect).not.toHaveBeenCalled();
    });

    it('redirects a POST for an offline case back to the read-only case overview', () => {
      const res = mockResponse();
      const next = jest.fn();
      offlineCaseGuard(buildRequest('POST', PageUrls.YOUR_SUPPORT, ecmCase), res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith(`${PageUrls.CITIZEN_HUB_BASE}${CASE_ID}?lng=en`);
    });

    it('redirects a representative back to the claimant-rep hub', () => {
      const res = mockResponse();
      const repCase = { ...ecmCase, caseUserRole: '[CLAIMANTNONLEGALREPRESENTATIVE]' } as CaseWithId;
      offlineCaseGuard(buildRequest('POST', PageUrls.YOUR_SUPPORT, repCase), res, jest.fn());
      expect(res.redirect).toHaveBeenCalledWith(`/claimant-rep-hub/${CASE_ID}?lng=en`);
    });

    it('redirects a blocked GET for an offline case', () => {
      const res = mockResponse();
      const next = jest.fn();
      offlineCaseGuard(buildRequest('GET', PageUrls.CONTACT_THE_TRIBUNAL, ecmCase), res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalled();
    });

    it('blocks updates to a cross-country transferred case too', () => {
      const res = mockResponse();
      const next = jest.fn();
      offlineCaseGuard(buildRequest('POST', PageUrls.YOUR_SUPPORT, crossCountryCase), res, next);
      expect(next).not.toHaveBeenCalled();
    });

    it('allows POSTs that do not act on the selected case', () => {
      const res = mockResponse();
      const next = jest.fn();
      offlineCaseGuard(buildRequest('POST', PageUrls.CASE_NUMBER_CHECK, ecmCase), res, next);
      expect(next).toHaveBeenCalled();
    });
  });
});
