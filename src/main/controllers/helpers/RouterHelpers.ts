import * as urlModule from 'url';

import config from 'config';
import { Request, Response } from 'express';
import { LoggerInstance } from 'winston';

import { AppRequest } from '../../definitions/appRequest';
import { YesOrNo } from '../../definitions/case';
import {
  DefaultValues,
  ErrorPages,
  LegacyUrls,
  PageUrls,
  VALID_DYNAMIC_URL_BASES,
  languages,
} from '../../definitions/constants';
import { FormFields } from '../../definitions/form';
import NumberUtils from '../../utils/NumberUtils';
import StringUtils from '../../utils/StringUtils';
import UrlUtils from '../../utils/UrlUtils';

export const handleSaveAsDraft = (res: Response): void => {
  return res.redirect(PageUrls.CLAIM_SAVED);
};

export const conditionalRedirect = (
  req: AppRequest,
  formFields: FormFields,
  condition: boolean | string | string[]
): boolean => {
  const matchingValues = Object.entries(req.body).find(([k]) => Object.keys(formFields).some(ff => ff === k));
  if (Array.isArray(condition) && matchingValues) {
    return matchingValues.some(v => {
      return condition.some(c => (Array.isArray(v) ? v.some(e => String(e) === c) : v.includes(c)));
    });
  }
  return matchingValues?.some(v => v === condition);
};

// Main function to redirect to the next page
export const returnNextPage = (req: AppRequest, res: Response, redirectUrl: string): void => {
  let nextPage = redirectUrl;
  if (req.session.returnUrl) {
    nextPage = req.session.returnUrl;
    req.session.returnUrl = undefined;
  }
  return res.redirect(returnValidUrl(nextPage));
};

function isDynamicUrlIdSegment(urlPart: string): boolean {
  if (NumberUtils.isNumericValue(urlPart) && urlPart.length <= 20) {
    return true;
  }
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(urlPart);
}

function getDynamicValidUrl(baseUrl: string, redirectUrl: string): string | undefined {
  const urlParts = baseUrl.split('/');
  let returnUrl = '';
  for (const urlPart of urlParts) {
    const matchedUrlPart = VALID_DYNAMIC_URL_BASES.find(url => url === urlPart);
    if (matchedUrlPart) {
      returnUrl += `/${matchedUrlPart}`;
    } else if (isDynamicUrlIdSegment(urlPart)) {
      returnUrl += `/${urlPart}`;
    }
  }
  if (returnUrl) {
    const parameters = UrlUtils.getRequestParamsFromUrl(redirectUrl);
    for (const param of parameters) {
      if (param !== DefaultValues.CLEAR_SELECTION_URL_PARAMETER) {
        returnUrl = addParameterToUrl(returnUrl, param);
      }
    }
    return returnUrl;
  }
  return undefined;
}

function getStaticValidUrl(baseUrl: string, redirectUrl: string, validUrls: string[]): string | undefined {
  for (const validUrl of validUrls) {
    if (baseUrl === validUrl) {
      const parameters = UrlUtils.getRequestParamsFromUrl(redirectUrl);
      let updatedUrl = validUrl;
      for (const param of parameters) {
        if (param !== DefaultValues.CLEAR_SELECTION_URL_PARAMETER) {
          updatedUrl = addParameterToUrl(validUrl, param);
        }
      }
      return updatedUrl;
    }
  }
  return undefined;
}

export const returnValidUrl = (redirectUrl: string, validUrls?: string[]): string => {
  validUrls = validUrls ?? Object.values(PageUrls);
  const et1BaseUrl = process.env.ET1_BASE_URL ?? `${config.get('services.et1Legacy.url')}`;
  // Add specific full ET1 paths as exact-match entries — never return raw redirectUrl (isFullEt1LegacyUrl branch removed)
  if (StringUtils.isNotBlank(et1BaseUrl)) {
    validUrls.push(
      et1BaseUrl + LegacyUrls.ET1_APPLY,
      et1BaseUrl + LegacyUrls.ET1_PATH,
      et1BaseUrl + LegacyUrls.ET1_SIGN_IN,
      et1BaseUrl + '/en' + LegacyUrls.ET1_APPLY + LegacyUrls.ET1_PATH,
      et1BaseUrl + '/cy' + LegacyUrls.ET1_APPLY + LegacyUrls.ET1_PATH
    );
  }
  validUrls.push(LegacyUrls.ET1_APPLY, LegacyUrls.ET1_PATH, LegacyUrls.ET1_SIGN_IN);

  const urlStr = redirectUrl.split('?');
  const baseUrl = urlStr[0];

  const staticUrl = getStaticValidUrl(baseUrl, redirectUrl, validUrls);
  if (staticUrl) {
    return staticUrl;
  }

  // Dynamic URL validation for respondent-number paths (e.g. /respondent/1/acas-cert-num)
  // NOTE: citizen-hub redirects must use returnSafeCitizenHubUrl instead of this function
  const dynamicUrl = getDynamicValidUrl(baseUrl, redirectUrl);
  if (dynamicUrl) {
    return dynamicUrl;
  }

  return ErrorPages.NOT_FOUND;
};

/**
 * Returns a constant language query string from the request URL.
 * Uses constant branches only so the redirect URL is not treated as unvalidated.
 */
export const getSafeLanguageParam = (req: AppRequest): string => {
  return req.url?.includes(languages.WELSH_URL_POSTFIX)
    ? languages.WELSH_URL_PARAMETER
    : languages.ENGLISH_URL_PARAMETER;
};

/**
 * Appends a constant language query string to a known-safe page path.
 */
export const returnSafePageUrl = (pageUrl: string, req: AppRequest): string => {
  return `${pageUrl}${getSafeLanguageParam(req)}`;
};

/**
 * Builds a safe citizen-hub redirect URL from a 16-digit case id.
 * Hyphenated CCD refs (1111-2222-3333-4444) are stripped first. Language uses constant query values only.
 *
 * @param caseId - The case ID to include in the URL
 * @param req - The request, used only to select a constant language parameter
 */
export const returnSafeCitizenHubUrl = (caseId: string | number, req: AppRequest): string => {
  const safeCaseId = NumberUtils.getSafeCaseIdDigits(caseId);
  if (!safeCaseId) {
    return PageUrls.CLAIMANT_APPLICATIONS;
  }
  return `${PageUrls.CITIZEN_HUB_BASE}${safeCaseId}${getSafeLanguageParam(req)}`;
};

/**
 * Builds a safe claimant-rep about-you redirect URL from a 16-digit case id.
 * Language uses constant query values only so Fortify cannot treat the Location as unvalidated.
 *
 * @param caseId - The case ID to include in the URL
 * @param req - The request, used only to select a constant language parameter
 */
export const returnSafeClaimantRepAboutYouUrl = (caseId: string | number, req: AppRequest): string => {
  const safeCaseId = NumberUtils.getSafeCaseIdDigits(caseId);
  if (!safeCaseId) {
    return PageUrls.CLAIMANT_APPLICATIONS;
  }
  return `${PageUrls.CLAIMANT_REP_ABOUT_YOU_BASE}${safeCaseId}${getSafeLanguageParam(req)}`;
};

/**
 * Builds a safe claimant-rep hub redirect URL from a 16-digit case id.
 * Language uses constant query values only so Fortify cannot treat the Location as unvalidated.
 *
 * @param caseId - The case ID to include in the URL
 * @param req - The request, used only to select a constant language parameter
 */
export const returnSafeClaimantRepHubUrl = (caseId: string | number, req: AppRequest): string => {
  const safeCaseId = NumberUtils.getSafeCaseIdDigits(caseId);
  if (!safeCaseId) {
    return PageUrls.CLAIMANT_APPLICATIONS;
  }
  return `${PageUrls.CLAIMANT_REP_HUB_BASE}${safeCaseId}${getSafeLanguageParam(req)}`;
};

/**
 * Builds a safe transferred-case redirect URL from a 16-digit case id.
 * caseId must remain in the query string so transferred-case and citizen-hub
 * navigation can resolve the correct case after redirect.
 * Language uses constant query values only.
 *
 * @param caseId - The case ID to include as a query parameter
 * @param req - The request, used only to select a constant language parameter
 */
export const returnSafeTransferredCaseUrl = (caseId: string | number, req: AppRequest): string => {
  const safeCaseId = NumberUtils.getSafeCaseIdDigits(caseId);
  if (!safeCaseId) {
    return PageUrls.CLAIMANT_APPLICATIONS;
  }
  // Keep caseId in the Location; session alone is not enough for overview → details hops
  return `${PageUrls.TRANSFERRED_CASE}${getSafeLanguageParam(req)}&caseId=${safeCaseId}`;
};

export const addParameterToUrl = (url: string, parameter: string): string => {
  if (StringUtils.isBlank(url)) {
    return DefaultValues.STRING_EMPTY;
  }
  if (StringUtils.isBlank(parameter)) {
    return url;
  }
  if (!url.includes(parameter)) {
    if (url.includes(DefaultValues.STRING_QUESTION_MARK)) {
      url = url + DefaultValues.STRING_AMPERSAND + parameter;
    } else {
      url = url + DefaultValues.STRING_QUESTION_MARK + parameter;
    }
  }
  return url;
};

export const validateLanguageParam = (lng: string): boolean => {
  const validLanguages = [languages.WELSH, languages.ENGLISH];
  return validLanguages.includes(lng);
};

export const getLanguageCode = (url: string): string => {
  if (!url?.includes('?')) {
    return languages.ENGLISH;
  }
  const urlParams = new URLSearchParams(url.split('?')[1]);
  const lng = urlParams.get('lng');
  if (lng && validateLanguageParam(lng)) {
    return lng;
  }
  return languages.ENGLISH;
};

export const getLanguageParam = (url: string): string => {
  if (getLanguageCode(url) === languages.WELSH) {
    return languages.WELSH_URL_PARAMETER;
  }
  return languages.ENGLISH_URL_PARAMETER;
};

export const returnSafeRedirectUrl = (req: Request, redirectUrl: string, logger: LoggerInstance): string => {
  const parsedUrl = getParsedUrl(redirectUrl);
  if (parsedUrl.host === null) {
    logger.info('No change to host in request. Redirect is safe');
  } else if (parsedUrl.host !== req.headers.host) {
    logger.error('Unauthorised External Redirect Attempted to %s', parsedUrl.href);
    logger.error(`Host ${parsedUrl.host} did not match to ${req.headers.host}`);
    return PageUrls.HOME;
  }
  return redirectUrl;
};

export const getParsedUrl = (redirectUrl: string): urlModule.UrlWithStringQuery => {
  return urlModule.parse(redirectUrl);
};

export const isReturnUrlIsCheckAnswers = (req: AppRequest): boolean => {
  return (
    req.session.returnUrl?.includes(PageUrls.CHECK_ANSWERS) ||
    req.session.returnUrl?.includes(PageUrls.CLAIMANT_REP_CHECK_ANSWERS)
  );
};

export const getClaimStepsUrl = (req: AppRequest): string => {
  return req.session.userCase?.claimantRepresentedQuestion === YesOrNo.YES
    ? PageUrls.CLAIM_STEPS_NON_HMCTS
    : PageUrls.CLAIM_STEPS;
};
