import dayjs from 'dayjs';

import { AppRequest } from '../../definitions/appRequest';
import { CaseWithId, YesOrNo } from '../../definitions/case';
import {
  PseResponseType,
  PseResponseTypeItem,
  RespondNotificationType,
  RespondNotificationTypeItem,
  SendNotificationType,
  SendNotificationTypeItem,
} from '../../definitions/complexTypes/sendNotificationTypeItem';
import {
  Applicant,
  FEATURE_FLAGS,
  NoticeOfECC,
  NotificationSubjects,
  PageUrls,
  Parties,
  ResponseRequired,
} from '../../definitions/constants';
import { SummaryListRow, addSummaryHtmlRow, addSummaryRow } from '../../definitions/govuk/govukSummaryList';
import { HubLinkNames, HubLinkStatus } from '../../definitions/hub';
import { AnyRecord, TypeItem } from '../../definitions/util-types';
import { datesStringToDateInLocale } from '../../helper/dateInLocale';
import { getFlagValue } from '../../modules/featureFlag/launchDarkly';

import { addNonAdminResponse, getSupportingMaterialDownloadLink } from './ApplicationDetailsHelper';
import { createDownloadLink } from './DocumentHelpers';
import { copyToOtherPartyRedirectUrl } from './LinkHelpers';
import { getLanguageParam } from './RouterHelpers';

export const getTribunalOrderOrRequestDetails = (
  translations: AnyRecord,
  item: SendNotificationTypeItem,
  url: string
): SummaryListRow[] => {
  const respondentRequestOrOrderDetails = [];

  if (item.value.sendNotificationSelectHearing) {
    respondentRequestOrOrderDetails.push(
      addSummaryRow(translations.hearing, item.value.sendNotificationSelectHearing.selectedLabel)
    );
  }

  respondentRequestOrOrderDetails.push(
    addSummaryRow(
      translations.notificationSubject,
      formatNotificationSubjects(item.value.sendNotificationSubject, translations)
    )
  );

  if (item.value.sendNotificationGroupClaims) {
    respondentRequestOrOrderDetails.push(
      addSummaryRow(translations.notificationType, translations[item.value.sendNotificationGroupClaims])
    );
  }

  respondentRequestOrOrderDetails.push(
    addSummaryRow(translations.dateSent, datesStringToDateInLocale(item.value.date, url)),
    addSummaryRow(translations.sentBy, translations.tribunal)
  );

  if (item.value.sendNotificationCaseManagement) {
    respondentRequestOrOrderDetails.push(
      addSummaryRow(translations.orderOrRequest, translations[item.value.sendNotificationCaseManagement])
    );
  }

  if (item.value.sendNotificationResponseTribunal) {
    const responseDueValue =
      isConsideringClaimsTogether(item) && item.value.sendNotificationResponseTribunal === ResponseRequired.YES
        ? translations.optionalViewDocumentForDetails
        : translations[item.value.sendNotificationResponseTribunal];
    respondentRequestOrOrderDetails.push(addSummaryRow(translations.responseDue, responseDueValue));
    if (
      item.value.sendNotificationResponseTribunal.startsWith(YesOrNo.YES) &&
      item.value.sendNotificationSelectParties
    ) {
      respondentRequestOrOrderDetails.push(
        addSummaryRow(translations.partyToRespond, translations[item.value.sendNotificationSelectParties])
      );
    }
  }

  if (item.value.sendNotificationAdditionalInfo) {
    respondentRequestOrOrderDetails.push(
      addSummaryRow(translations.addInfo, item.value.sendNotificationAdditionalInfo)
    );
  }

  const docs = item.value.sendNotificationUploadDocument;
  if (docs?.length) {
    docs.forEach(doc => {
      respondentRequestOrOrderDetails.push(
        addSummaryRow(translations.description, doc.value.shortDescription),
        addSummaryHtmlRow(translations.document, createDownloadLink(doc.value.uploadedDocument))
      );
    });
  }

  if (item.value.sendNotificationWhoCaseOrder) {
    respondentRequestOrOrderDetails.push(
      addSummaryRow(translations.orderMadeBy, translations[item.value.sendNotificationWhoCaseOrder]),
      addSummaryRow(translations.fullName, item.value.sendNotificationFullName)
    );
  } else if (item.value.sendNotificationRequestMadeBy) {
    respondentRequestOrOrderDetails.push(
      addSummaryRow(translations.requestMadeBy, translations[item.value.sendNotificationRequestMadeBy]),
      addSummaryRow(translations.fullName, item.value.sendNotificationFullName)
    );
  } else if (item.value.sendNotificationGroupClaimsMadeBy) {
    respondentRequestOrOrderDetails.push(
      addSummaryRow(translations.orderMadeBy, translations[item.value.sendNotificationGroupClaimsMadeBy]),
      addSummaryRow(translations.fullName, item.value.sendNotificationFullName3)
    );
  }

  respondentRequestOrOrderDetails.push(
    addSummaryRow(translations.sentTo, translations[item.value.sendNotificationNotify])
  );

  return respondentRequestOrOrderDetails;
};

export const getRedirectUrlForNotification = (
  notification: SendNotificationTypeItem,
  responseRequired: boolean,
  url: string
): string => {
  if (notification.value.sendNotificationSubjectString?.includes(NotificationSubjects.GENERAL_CORRESPONDENCE)) {
    return PageUrls.GENERAL_CORRESPONDENCE_NOTIFICATION_DETAILS.replace(
      ':itemId',
      `${notification.id}${getLanguageParam(url)}`
    );
  }

  let pageUrl: string = PageUrls.NOTIFICATION_DETAILS;
  if (responseRequired) {
    pageUrl = PageUrls.TRIBUNAL_RESPOND_TO_ORDER;
  }
  return pageUrl.replace(':orderId', `${notification.id}${getLanguageParam(url)}`);
};

/**
 * Sets "showAlert" and "needsResponse" for a notification for the notification banner on citizen hub.
 */
export const setNotificationBannerData = (
  notifications: SendNotificationTypeItem[],
  url: string
): SendNotificationTypeItem[] => {
  if (notifications?.length) {
    notifications.forEach(item => {
      item.isConsideringClaimsTogether = isConsideringClaimsTogether(item);
      const actionableNotification = isActionableNotification(item);
      if (!actionableNotification) {
        item.showAlert = false;
        return;
      }
      const responseRequired = anyResponseRequired(item);
      item.redirectUrl = getRedirectUrlForNotification(item, false, url);
      item.respondUrl = getRedirectUrlForNotification(item, responseRequired, url);
      item.showAlert = true;
      item.needsResponse = responseRequired;
    });
    return notifications;
  }
};

/**
 * Returns a filtered list of notifications where ANY criteria are matched:
 * 1. Notification is not viewed or started yet
 * 2. A response on the notification is not viewed
 * 3. A response on the notification requires a response where none has been given yet
 */
function isActionableNotification(notification: SendNotificationTypeItem): boolean {
  if (notification.value.sendNotificationNotify === Parties.RESPONDENT_ONLY) {
    return false;
  }
  if (isGroupClaimsNotification(notification)) {
    if (
      notification.value.notificationState === HubLinkStatus.VIEWED ||
      notification.value.notificationState === HubLinkStatus.SUBMITTED ||
      notification.value.notificationState === HubLinkStatus.STORED
    ) {
      return false;
    }
  }
  if (
    notification.value.notificationState === HubLinkStatus.NOT_VIEWED ||
    notification.value.notificationState === HubLinkStatus.NOT_STARTED_YET ||
    notification.value.notificationState === HubLinkStatus.RESPONSE_OPTIONAL
  ) {
    return true;
  }
  if (requiresResponse(notification.value) && !hasClaimantResponded(notification.value)) {
    return true;
  }
  return !!notification.value.respondNotificationTypeCollection?.some(
    r => claimantRelevant(r) && r.value?.isClaimantResponseDue
  );
}

export const isConsideringClaimsTogether = (sendNotification: SendNotificationTypeItem): boolean => {
  const val = sendNotification?.value;
  if (!val) {
    return false;
  }
  return (
    val.sendNotificationGroupClaims === NotificationSubjects.CONSIDERING_CLAIMS_TOGETHER ||
    val.sendNotificationSubject?.includes(NotificationSubjects.CONSIDERING_CLAIMS_TOGETHER)
  );
};

export const isGroupClaimsNotification = (sendNotification: SendNotificationTypeItem): boolean => {
  const val = sendNotification?.value;
  if (!val) {
    return false;
  }
  return (
    isConsideringClaimsTogether(sendNotification) ||
    val.sendNotificationSubject?.includes(NotificationSubjects.GROUP_CLAIMS)
  );
};

export const isGroupClaimsResponseExpired = (sendNotification: SendNotificationTypeItem): boolean => {
  if (sendNotification?.value?.date) {
    const dateSent = dayjs(sendNotification.value.date);
    if (dateSent.isValid()) {
      const expiryDate = dateSent.add(7, 'day');
      return dayjs().isAfter(expiryDate, 'day');
    }
  }
  return false;
};

export const anyResponseRequired = (sendNotification: SendNotificationTypeItem): boolean => {
  if (!sendNotification?.value) {
    return false;
  }
  const val = sendNotification.value;

  if (val.respondStoredCollection?.some(r => r.value.from === Applicant.CLAIMANT)) {
    return false;
  }

  if (isGroupClaimsNotification(sendNotification)) {
    if (val.respondCollection?.some(r => r.value.from === Applicant.CLAIMANT)) {
      return false;
    }
    if (
      val.sendNotificationResponseTribunal !== ResponseRequired.YES ||
      val.sendNotificationSelectParties === Parties.RESPONDENT_ONLY
    ) {
      return false;
    }
    return !isGroupClaimsResponseExpired(sendNotification);
  }

  if (val.notificationState === HubLinkStatus.NOT_STARTED_YET) {
    return true;
  }
  return !!val.respondNotificationTypeCollection?.some(
    response => response.value?.isClaimantResponseDue === YesOrNo.YES
  );
};

export const activateTribunalOrdersAndRequestsLink = async (
  items: SendNotificationTypeItem[],
  userCase: CaseWithId
): Promise<void> => {
  if (!userCase.hubLinksStatuses) {
    return;
  }

  let notices: SendNotificationTypeItem[];
  const eccFlag = await getFlagValue(FEATURE_FLAGS.ECC, null);

  if (eccFlag) {
    notices = items?.filter(
      notice =>
        notice.value.sendNotificationNotify !== Parties.RESPONDENT_ONLY ||
        notice.value.sendNotificationSubjectString?.includes(NotificationSubjects.ECC)
    );
  } else {
    notices = items?.filter(notice => notice.value.sendNotificationNotify !== Parties.RESPONDENT_ONLY);
  }

  if (!notices?.length) {
    if (
      userCase.acknowledgementOfClaimLetterDetail?.length ||
      userCase.responseAcknowledgementDocumentDetail?.length ||
      userCase.responseRejectionDocumentDetail?.length
    ) {
      userCase.hubLinksStatuses[HubLinkNames.TribunalOrders] = HubLinkStatus.READY_TO_VIEW;
    }
  } else if (notices.some(item => item.value.notificationState === HubLinkStatus.NOT_STARTED_YET)) {
    userCase.hubLinksStatuses[HubLinkNames.TribunalOrders] = HubLinkStatus.NOT_STARTED_YET;
  } else if (notices.some(item => item.value.notificationState === HubLinkStatus.NOT_VIEWED)) {
    userCase.hubLinksStatuses[HubLinkNames.TribunalOrders] = HubLinkStatus.NOT_VIEWED;
  } else if (notices.some(item => item.value.notificationState === HubLinkStatus.STORED)) {
    userCase.hubLinksStatuses[HubLinkNames.TribunalOrders] = HubLinkStatus.STORED;
  } else if (notices.some(item => item.value.notificationState === HubLinkStatus.RESPONSE_OPTIONAL)) {
    userCase.hubLinksStatuses[HubLinkNames.TribunalOrders] = HubLinkStatus.RESPONSE_OPTIONAL;
  } else if (notices.some(item => item.value.notificationState === HubLinkStatus.SUBMITTED)) {
    userCase.hubLinksStatuses[HubLinkNames.TribunalOrders] = HubLinkStatus.SUBMITTED;
  } else if (notices.some(item => item.value.notificationState === HubLinkStatus.VIEWED)) {
    userCase.hubLinksStatuses[HubLinkNames.TribunalOrders] = HubLinkStatus.VIEWED;
  }
};

/**
 * Filter out Hearing only notifications
 * @param notifications
 */
export const filterOutSpecialNotifications = (
  notifications: SendNotificationTypeItem[]
): SendNotificationTypeItem[] => {
  return notifications?.filter(it => it.value.sendNotificationSubjectString !== NotificationSubjects.HEARING);
};

/**
 * Check if any notication showAlert is true
 * @param notifications
 */
export const shouldShowNotificationsBanner = (notifications: SendNotificationTypeItem[]): boolean => {
  return notifications?.some(notification => notification.showAlert);
};

function requiresResponse(notification: SendNotificationType) {
  return (
    notification.sendNotificationResponseTribunal === ResponseRequired.YES &&
    notification.sendNotificationSelectParties !== Parties.RESPONDENT_ONLY
  );
}

function hasClaimantResponded(notification: SendNotificationType) {
  return (
    notification.respondCollection?.some(r => r.value.from === Applicant.CLAIMANT) ||
    notification.respondStoredCollection?.some(r => r.value.from === Applicant.CLAIMANT)
  );
}

const claimantRelevant = (response: TypeItem<RespondNotificationType>): boolean => {
  return response.value.respondNotificationPartyToNotify !== Parties.RESPONDENT_ONLY;
};

export const getSinglePseResponseDisplay = async (
  response: TypeItem<PseResponseType>,
  translations: AnyRecord,
  req: AppRequest
): Promise<SummaryListRow[]> => {
  return getNonAdminResponse(response, req, translations);
};

export const getNotificationResponses = async (
  sendNotificationType: SendNotificationType,
  translations: AnyRecord,
  req: AppRequest
): Promise<any> => {
  const nonAdminRespondCollection = sendNotificationType?.respondCollection || [];
  const storedRespondCollection = sendNotificationType?.respondStoredCollection || [];
  const adminResponseCollection = sendNotificationType?.respondNotificationTypeCollection || [];
  const allResponses: any[] = [];
  const combinedResponses = [...nonAdminRespondCollection, ...adminResponseCollection, ...storedRespondCollection];
  if (!combinedResponses.length) {
    return [];
  }
  combinedResponses.sort(sortResponsesByDate);
  for (const response of combinedResponses) {
    let responseToAdd;
    if (instanceOfPseResponse(response)) {
      responseToAdd = await getNonAdminResponse(response, req, translations);
    } else {
      responseToAdd = await populateAdminResponse(response, req, translations);
    }
    if (responseToAdd !== undefined) {
      allResponses.push(responseToAdd);
    }
  }

  return allResponses;
};

const populateAdminResponse = async (
  response: RespondNotificationTypeItem,
  req: AppRequest,
  translations: AnyRecord
): Promise<any> => {
  if (response.value.respondNotificationPartyToNotify === Parties.RESPONDENT_ONLY) {
    return;
  }
  const responseDate = datesStringToDateInLocale(response.value.respondNotificationDate, req.url);
  return [
    {
      key: {
        text: translations.responseItem,
        classes: 'govuk-!-font-weight-regular-m',
      },
      value: { text: response.value.respondNotificationTitle },
    },
    {
      key: {
        text: translations.date,
        classes: 'govuk-!-font-weight-regular-m',
      },
      value: { text: responseDate },
    },
    {
      key: {
        text: translations.sentBy,
        classes: 'govuk-!-font-weight-regular-m',
      },
      value: { text: translations.tribunal },
    },
    {
      key: {
        text: translations.orderOrRequest,
        classes: 'govuk-!-font-weight-regular-m',
      },
      value: { text: translations[response.value.respondNotificationCmoOrRequest] },
    },
    {
      key: {
        text: translations.responseDue,
        classes: 'govuk-!-font-weight-regular-m',
      },
      value: { text: translations[response.value.respondNotificationResponseRequired] },
    },
    {
      key: {
        text: translations.partyToRespond,
        classes: 'govuk-!-font-weight-regular-m',
      },
      value: { text: translations[response.value.respondNotificationWhoRespond] },
    },
    {
      key: {
        text: translations.additionalInfo,
        classes: 'govuk-!-font-weight-regular-m',
      },
      value: { text: response.value.respondNotificationAdditionalInfo },
    },
    {
      key: {
        text: translations.description,
        classes: 'govuk-!-font-weight-regular-m',
      },
      value: {
        text: response.value.respondNotificationUploadDocument?.find(element => element !== undefined).value
          .shortDescription,
      },
    },
    {
      key: {
        text: translations.document,
        classes: 'govuk-!-font-weight-regular-m',
      },
      value: {
        html: getSupportingMaterialDownloadLink(
          response.value.respondNotificationUploadDocument?.find(element => element !== undefined).value
            .uploadedDocument
        ),
      },
    },
    {
      key: {
        text: translations.requestMadeBy,
        classes: 'govuk-!-font-weight-regular-m',
      },
      value: {
        text:
          response.value.respondNotificationRequestMadeBy === 'Request'
            ? translations[response.value.respondNotificationRequestMadeBy]
            : translations[response.value.respondNotificationCaseManagementMadeBy],
      },
    },
    {
      key: {
        text: translations.fullName,
        classes: 'govuk-!-font-weight-regular-m',
      },
      value: { text: response.value.respondNotificationFullName },
    },
    {
      key: {
        text: translations.sentTo,
        classes: 'govuk-!-font-weight-regular-m',
      },
      value: { text: translations[response.value.respondNotificationPartyToNotify] },
    },
  ];
};

async function getNonAdminResponse(response: TypeItem<PseResponseType>, req: AppRequest, translations: AnyRecord) {
  const responseDate = datesStringToDateInLocale(response.value.date, req.url);
  if (
    response.value.from === Applicant.CLAIMANT ||
    (response.value.from === Applicant.RESPONDENT && response.value.copyToOtherParty === YesOrNo.YES)
  ) {
    return addNonAdminResponse(translations, response, req.session.user?.accessToken, responseDate);
  }
}

export const getClaimantTribunalResponseBannerContent = (
  notifications: SendNotificationTypeItem[],
  languageParam: string
): { redirectUrl: string; copyToOtherParty?: string }[] => {
  if (!notifications?.length) {
    return [];
  }

  return notifications.flatMap(
    notification =>
      notification.value.respondCollection
        ?.filter(
          response =>
            response.value.from === Applicant.CLAIMANT && response.value.responseState !== HubLinkStatus.VIEWED
        )
        .map(response => ({
          redirectUrl: `/notification-details/${notification.id}${languageParam}`,
          copyToOtherParty: response.value.copyToOtherParty,
          sendNotificationSubject: notification.value.sendNotificationSubject,
        })) ?? []
  );
};

const sortResponsesByDate = (
  a: PseResponseTypeItem | RespondNotificationTypeItem,
  b: PseResponseTypeItem | RespondNotificationTypeItem
): number => {
  const typeA = instanceOfPseResponse(a);
  const typeB = instanceOfPseResponse(b);
  const da = typeA ? new Date(a.value.date) : new Date(a.value.respondNotificationDate);
  const db = typeB ? new Date(b.value.date) : new Date(b.value.respondNotificationDate);

  return da.valueOf() - db.valueOf();
};

function instanceOfPseResponse(
  object: PseResponseTypeItem | RespondNotificationTypeItem
): object is PseResponseTypeItem {
  return 'date' in object.value;
}

export function determineRedirectUrl(req: AppRequest, selectedRequestOrOrder: SendNotificationTypeItem): string {
  if (req.session.userCase.hasSupportingMaterial === YesOrNo.YES) {
    return (
      PageUrls.RESPONDENT_SUPPORTING_MATERIAL.replace(':appId', selectedRequestOrOrder.id) + getLanguageParam(req.url)
    );
  }

  if (
    selectedRequestOrOrder?.value?.sendNotificationSubject.includes(NotificationSubjects.ECC) &&
    selectedRequestOrOrder?.value?.sendNotificationEccQuestion === NoticeOfECC
  ) {
    return PageUrls.TRIBUNAL_RESPONSE_CYA + getLanguageParam(req.url);
  }
  return copyToOtherPartyRedirectUrl(req.session.userCase) + getLanguageParam(req.url);
}

export function formatNotificationSubjects(keys: string[] = [], translations: AnyRecord): string {
  return keys.map(key => translations[key] || key).join(', ');
}
