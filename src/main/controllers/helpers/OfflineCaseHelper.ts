import { NextFunction, Response } from 'express';

import { AppRequest } from '../../definitions/appRequest';
import { CaseWithId } from '../../definitions/case';
import { InterceptPaths, PageUrls, Roles } from '../../definitions/constants';
import { CaseState } from '../../definitions/definition';
import { HubLinkNames } from '../../definitions/hub';
import { getLogger } from '../../logger';
import NumberUtils from '../../utils/NumberUtils';

import { getSafeLanguageParam, returnSafeCitizenHubUrl } from './RouterHelpers';

const logger = getLogger('OfflineCaseHelper');

// Mirrors et-cos CaseTransferInfoService.resolveTransferType: "Transferred to ECM" (or a Transferred
// state with no linkedCaseCT) is an offline/ECM transfer; any other "Transferred to <office>" value is a
// cross-country transfer that continues online under a new case.
const TRANSFERRED_TO_ECM = 'Transferred to ECM';
const TRANSFERRED_TO_PREFIX = 'Transferred to ';

const isCrossCountryLinkedCaseCT = (linkedCaseCT?: string): boolean =>
  !!linkedCaseCT && linkedCaseCT.startsWith(TRANSFERRED_TO_PREFIX) && linkedCaseCT !== TRANSFERRED_TO_ECM;

/**
 * Any case transferred out of this online case (offline to ECM, or to another office). The original case is
 * read-only either way.
 */
export const isTransferredCase = (userCase?: Partial<CaseWithId>): boolean =>
  userCase?.state === CaseState.TRANSFERRED || userCase?.linkedCaseCT?.startsWith(TRANSFERRED_TO_PREFIX) === true;

/**
 * A case transferred out of the online service to ECM / an offline process. These cases stay visible to the
 * user but are read-only: documents can be viewed, nothing can be submitted.
 */
export const isOfflineCase = (userCase?: Partial<CaseWithId>): boolean =>
  isTransferredCase(userCase) && !isCrossCountryLinkedCaseCT(userCase?.linkedCaseCT);

/**
 * A case transferred to another tribunal office, which continues online under a new case number.
 * These keep using the transferred-case information page.
 */
export const isCrossCountryTransferredCase = (userCase?: Partial<CaseWithId>): boolean =>
  isTransferredCase(userCase) && isCrossCountryLinkedCaseCT(userCase?.linkedCaseCT);

/**
 * Pages reached with GET that start or complete an action which would change the case. Offline cases are
 * redirected back to the read-only case overview instead.
 */
export const OFFLINE_CASE_BLOCKED_GET_PATHS: string[] = [
  PageUrls.CONTACT_THE_TRIBUNAL,
  PageUrls.TRIBUNAL_CONTACT_SELECTED,
  PageUrls.REMOVE_FILE,
  PageUrls.CONTACT_APPLICATION,
  PageUrls.COPY_TO_OTHER_PARTY,
  PageUrls.COPY_TO_OTHER_PARTY_NOT_SYSTEM_USER,
  PageUrls.CONTACT_THE_TRIBUNAL_CYA,
  PageUrls.CONTACT_THE_TRIBUNAL_CYA_NOT_SYSTEM_USER,
  PageUrls.RESPOND_TO_APPLICATION_SELECTED,
  PageUrls.RESPONDENT_SUPPORTING_MATERIAL,
  PageUrls.REMOVE_SUPPORTING_MATERIAL,
  PageUrls.RESPONDENT_APPLICATION_CYA,
  PageUrls.RESPOND_TO_TRIBUNAL_RESPONSE,
  PageUrls.TRIBUNAL_RESPOND_TO_ORDER,
  PageUrls.TRIBUNAL_RESPONSE_CYA,
  PageUrls.TRIBUNAL_RESPONSE_CYA_NOT_SYSTEM_USER,
  PageUrls.PREPARE_DOCUMENTS,
  PageUrls.ABOUT_HEARING_DOCUMENTS,
  PageUrls.AGREEING_DOCUMENTS_FOR_HEARING,
  PageUrls.HEARING_DOCUMENT_UPLOAD,
  PageUrls.HEARING_DOCUMENT_REMOVE,
  PageUrls.BUNDLES_DOCS_FOR_HEARING_CYA,
  PageUrls.STORED_TO_SUBMIT,
  PageUrls.STORED_TO_SUBMIT_RESPONSE,
  PageUrls.STORED_TO_SUBMIT_TRIBUNAL,
  PageUrls.APPOINT_LEGAL_REPRESENTATIVE,
  PageUrls.CHANGE_LEGAL_REPRESENTATIVE,
  PageUrls.YOUR_SUPPORT,
  PageUrls.YOUR_SUPPORT_REDIRECT,
  PageUrls.YOUR_SUPPORT_CALLBACK,
  PageUrls.CLAIMANT_REP_ABOUT_YOU,
  PageUrls.CLAIMANT_REP_EDIT_NAME,
  PageUrls.CLAIMANT_REP_EDIT_EMAIL,
  InterceptPaths.CHANGE_DETAILS,
  InterceptPaths.SUBMIT_CASE,
  InterceptPaths.SUBMIT_REP_CASE,
  InterceptPaths.SUBMIT_TRIBUNAL_CYA,
  InterceptPaths.SUBMIT_RESPONDENT_CYA,
  InterceptPaths.SUBMIT_BUNDLES_HEARING_DOCS_CYA,
  InterceptPaths.STORE_TRIBUNAL_CYA,
  InterceptPaths.STORE_RESPONDENT_CYA,
  InterceptPaths.TRIBUNAL_RESPONSE_STORE_CYA,
  InterceptPaths.TRIBUNAL_RESPONSE_SUBMIT_CYA,
];

// Hub links that only lead to actions (contacting the tribunal, updating support needs or personal details).
const OFFLINE_CASE_HIDDEN_HUB_LINKS: ReadonlySet<string> = new Set<string>([
  HubLinkNames.AboutYou,
  HubLinkNames.ContactTribunal,
  HubLinkNames.YourSupport,
]);

/**
 * Whether a hub task-list link is shown for the case. Offline cases keep the links that lead to case details
 * and documents, and drop those that only lead to actions.
 */
export const isHubLinkAvailable = (userCase: Partial<CaseWithId>, linkName: string): boolean =>
  !isOfflineCase(userCase) || !OFFLINE_CASE_HIDDEN_HUB_LINKS.has(linkName);

/**
 * POST routes that do not act on the case held in the session (starting a new claim, assigning another
 * claim, address lookup), so they stay available while an offline case is selected. Every other POST is
 * blocked for an offline case.
 */
export const OFFLINE_CASE_ALLOWED_POST_PATHS: ReadonlySet<string> = new Set<string>([
  PageUrls.LIP_OR_REPRESENTATIVE,
  PageUrls.SINGLE_OR_MULTIPLE_CLAIM,
  PageUrls.ACAS_MULTIPLE_CLAIM,
  PageUrls.VALID_ACAS_REASON,
  PageUrls.RETURN_TO_EXISTING,
  PageUrls.CASE_NUMBER_CHECK,
  PageUrls.YOUR_DETAILS_FORM,
  PageUrls.YOUR_DETAILS_CYA,
  PageUrls.ADDRESS_LOOK_UP,
]);

const isRepresentingCase = (userCase: Partial<CaseWithId>): boolean =>
  (userCase.caseUserRole ?? '').replace(/[[\]]/g, '').toUpperCase() === Roles.CLAIMANT_NON_LEGAL_REP_WITHOUT_BRACKETS;

/**
 * The read-only case overview for the case in the session: the claimant-rep hub for a case the user is
 * representing someone on, otherwise the citizen hub. Case id is reduced to its 16 digits.
 */
export const getReadOnlyOverviewUrl = (req: AppRequest): string => {
  const userCase = req.session.userCase;
  const safeCaseId = NumberUtils.getSafeCaseIdDigits(userCase?.id);
  if (safeCaseId && isRepresentingCase(userCase)) {
    return PageUrls.CLAIMANT_REP_HUB.replace(':caseId', safeCaseId) + getSafeLanguageParam(req);
  }
  return returnSafeCitizenHubUrl(userCase?.id, req);
};

const redirectToReadOnlyOverview = (req: AppRequest, res: Response): void => {
  logger.info(`Blocked ${req.method} ${req.path} for read-only transferred case ${req.session.userCase?.id}`);
  res.redirect(getReadOnlyOverviewUrl(req));
};

/**
 * Express middleware: stops any action that would change a transferred case and sends the user back to the
 * read-only case overview.
 */
export const offlineCaseGuard = (req: AppRequest, res: Response, next: NextFunction): void => {
  if (!isTransferredCase(req.session?.userCase)) {
    return next();
  }
  if (req.method === 'POST' && OFFLINE_CASE_ALLOWED_POST_PATHS.has(req.path)) {
    return next();
  }
  return redirectToReadOnlyOverview(req, res);
};
