import YourSupportController from '../../../main/controllers/YourSupportController';
import * as CaseHelper from '../../../main/controllers/helpers/CaseHelpers';
import { CaseFlags, CaseTypeId, YesOrNo } from '../../../main/definitions/case';
import { PageUrls, languages } from '../../../main/definitions/constants';
import { CaseState } from '../../../main/definitions/definition';
import * as CuiYourSupportFeatureModule from '../../../main/modules/featureFlag/CuiYourSupportFeature';
import * as LaunchDarkly from '../../../main/modules/featureFlag/launchDarkly';
import * as CuiService from '../../../main/services/CuiService';
import { mockRequest } from '../mocks/mockRequest';
import { mockResponse } from '../mocks/mockResponse';

const CASE_ID = '1234567890123456';
const EN = languages.ENGLISH_URL_PARAMETER;

const handleUpdateDraftCaseMock = jest
  .spyOn(CaseHelper, 'handleUpdateDraftCase')
  .mockImplementation(() => Promise.resolve());
const handleUpdateSubmittedCaseFlagsMock = jest
  .spyOn(CaseHelper, 'handleUpdateSubmittedCaseFlags')
  .mockImplementation(() => Promise.resolve());

const yourSupportTranslations = {
  continueToQuestions: 'Continue to the questions',
  details: [] as unknown[],
  detailsSummary: {},
  errors: {},
  errorSummaryTitle: 'There is a problem',
  h1: 'Tell us if you need support',
  legend: 'Your Support',
  noSupport: 'I do not need any support at this time',
  p: 'Some people need support.',
};

const confirmationTranslations = {
  buttonText: 'Continue your claim',
  h1: 'You have added your support request to your claim',
  h2: 'What happens next',
  p: 'Once you submit your claim, the tribunal will review your support request.',
  saveForLater: 'Save as draft',
};

const submittedConfirmationTranslations = {
  buttonText: 'Return to case overview',
  h1: 'You have added your support request',
  h2: 'What happens next',
  p: 'The tribunal will review your support request.',
};

const getCuiFlagPath = () => [{ id: 'party-path-id', name: 'Party' }];
const getCcdFlagPath = () => [{ id: 'party-path-id', value: 'Party' }];

const getSupportFlag = () => ({
  id: 'support-flag-id',
  value: {
    name: 'Support',
    flagCode: 'RA0001',
    path: getCuiFlagPath(),
    status: 'Active',
  },
});

const getCcdSupportFlag = () => ({
  id: 'support-flag-id',
  value: {
    name: 'Support',
    flagCode: 'RA0001',
    path: getCcdFlagPath(),
    status: 'Active',
  },
});

describe('Your Support Controller', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(CuiYourSupportFeatureModule, 'getCuiYourSupportFeature').mockReturnValue({
      getSupportPageUrl: jest.fn().mockReturnValue(PageUrls.YOUR_SUPPORT),
      isEnabled: jest.fn().mockReturnValue(true),
    } as unknown as CuiYourSupportFeatureModule.CuiYourSupportFeature);
  });

  it('should render the draft support page with the no support option', async () => {
    const controller = new YourSupportController();
    const req = mockRequest({
      userCase: { state: CaseState.AWAITING_SUBMISSION_TO_HMCTS },
    });
    (req as any).t = jest.fn().mockReturnValue(yourSupportTranslations);
    const res = mockResponse();

    await controller.get(req, res);

    expect(res.render).toHaveBeenCalledWith(
      'your-support',
      expect.objectContaining({
        showNoSupport: true,
      })
    );
  });

  it('should redirect draft cases to reasonable adjustments when CUI your support is disabled', async () => {
    jest.spyOn(CuiYourSupportFeatureModule, 'getCuiYourSupportFeature').mockReturnValue({
      getSupportPageUrl: jest.fn().mockReturnValue(PageUrls.REASONABLE_ADJUSTMENTS),
      isEnabled: jest.fn().mockReturnValue(false),
    } as unknown as CuiYourSupportFeatureModule.CuiYourSupportFeature);
    const controller = new YourSupportController();
    const req = mockRequest({
      userCase: { state: CaseState.AWAITING_SUBMISSION_TO_HMCTS },
    });
    const res = mockResponse();

    await controller.get(req, res);

    expect(res.redirect).toHaveBeenCalledWith(PageUrls.REASONABLE_ADJUSTMENTS + EN);
  });

  describe.each(['get', 'post', 'redirectToCuiJourney', 'callback', 'confirmation', 'submittedConfirmation'] as const)(
    '%s with CUI your support disabled',
    handler => {
      it.each([
        {
          name: 'England and Wales draft claim',
          caseTypeId: CaseTypeId.ENGLAND_WALES,
          id: CASE_ID,
          state: CaseState.AWAITING_SUBMISSION_TO_HMCTS,
          represented: YesOrNo.NO,
          languageParam: languages.ENGLISH_URL_PARAMETER,
          redirectUrl: PageUrls.REASONABLE_ADJUSTMENTS,
        },
        {
          name: 'represented Scotland draft claim in Welsh',
          caseTypeId: CaseTypeId.SCOTLAND,
          id: CASE_ID,
          state: CaseState.AWAITING_SUBMISSION_TO_HMCTS,
          represented: YesOrNo.YES,
          languageParam: languages.WELSH_URL_PARAMETER,
          redirectUrl: PageUrls.REASONABLE_ADJUSTMENTS,
        },
        {
          name: 'England and Wales submitted case',
          caseTypeId: CaseTypeId.ENGLAND_WALES,
          id: CASE_ID,
          state: CaseState.SUBMITTED,
          represented: YesOrNo.NO,
          languageParam: languages.ENGLISH_URL_PARAMETER,
          redirectUrl: `${PageUrls.CITIZEN_HUB_BASE}${CASE_ID}`,
        },
        {
          name: 'Scotland submitted case in Welsh',
          caseTypeId: CaseTypeId.SCOTLAND,
          id: CASE_ID,
          state: CaseState.SUBMITTED,
          represented: YesOrNo.YES,
          languageParam: languages.WELSH_URL_PARAMETER,
          redirectUrl: `${PageUrls.CITIZEN_HUB_BASE}${CASE_ID}`,
        },
        {
          name: 'missing case',
          caseTypeId: undefined,
          id: undefined,
          state: undefined,
          represented: YesOrNo.NO,
          languageParam: languages.ENGLISH_URL_PARAMETER,
          redirectUrl: PageUrls.CLAIMANT_APPLICATIONS,
        },
      ])('should preserve the existing redirect for a $name without fetching or saving CUI data', async caseData => {
        const flagMock = jest.spyOn(LaunchDarkly, 'getFlagValue').mockResolvedValue(false);
        try {
          jest
            .spyOn(CuiYourSupportFeatureModule, 'getCuiYourSupportFeature')
            .mockReturnValue(new CuiYourSupportFeatureModule.CuiYourSupportFeature());
          const getCuiServiceMock = jest.spyOn(CuiService, 'getCuiService');
          const getOneTimeToken = jest.fn();
          const getToken = jest.fn();
          const controller = new YourSupportController({ getOneTimeToken, getToken });
          const req = mockRequest({
            body: { reasonableAdjustments: YesOrNo.YES },
            userCase: {
              id: caseData.id,
              caseTypeId: caseData.caseTypeId,
              state: caseData.state,
              claimantRepresentedQuestion: caseData.represented,
              reasonableAdjustments: YesOrNo.NO,
              updateDraftCaseError: 'Existing draft save error',
              claimantExternalFlags: { details: [getCcdSupportFlag()] },
            },
          });
          const originalUserCase = { ...req.session.userCase };
          req.url = PageUrls.YOUR_SUPPORT + caseData.languageParam;
          const res = mockResponse();

          await controller[handler](req, res);

          expect(res.redirect).toHaveBeenCalledWith(caseData.redirectUrl + caseData.languageParam);
          expect(res.render).not.toHaveBeenCalled();
          expect(getCuiServiceMock).not.toHaveBeenCalled();
          expect(getToken).not.toHaveBeenCalled();
          expect(getOneTimeToken).not.toHaveBeenCalled();
          expect(handleUpdateDraftCaseMock).not.toHaveBeenCalled();
          expect(handleUpdateSubmittedCaseFlagsMock).not.toHaveBeenCalled();
          expect(req.session.userCase).toEqual(originalUserCase);
          expect(req.session.errors).toBeUndefined();
          expect(req.session.yourSupportSaveError).toBeUndefined();
        } finally {
          flagMock.mockRestore();
        }
      });
    }
  );

  it('should set the return url when your support is opened from claim steps', async () => {
    const controller = new YourSupportController();
    const req = mockRequest({
      userCase: { state: CaseState.AWAITING_SUBMISSION_TO_HMCTS },
    });
    req.query = { redirect: 'CLAIM_STEPS' };
    (req as any).t = jest.fn().mockReturnValue(yourSupportTranslations);
    const res = mockResponse();

    await controller.get(req, res);

    expect(req.session.returnUrl).toBe(PageUrls.CLAIM_STEPS + EN);
    expect(res.render).toHaveBeenCalledWith(
      'your-support',
      expect.objectContaining({
        cancelLink: PageUrls.CLAIM_STEPS + EN,
      })
    );
  });

  it('should preserve language in the return url when your support is opened from claim steps', async () => {
    const controller = new YourSupportController();
    const req = mockRequest({
      userCase: { state: CaseState.AWAITING_SUBMISSION_TO_HMCTS },
    });
    req.query = { redirect: 'CLAIM_STEPS' };
    req.url = PageUrls.YOUR_SUPPORT + languages.WELSH_URL_PARAMETER;
    (req as any).t = jest.fn().mockReturnValue(yourSupportTranslations);
    const res = mockResponse();

    await controller.get(req, res);

    expect(req.session.returnUrl).toBe(PageUrls.CLAIM_STEPS + languages.WELSH_URL_PARAMETER);
    expect(res.render).toHaveBeenCalledWith(
      'your-support',
      expect.objectContaining({
        cancelLink: PageUrls.CLAIM_STEPS + languages.WELSH_URL_PARAMETER,
      })
    );
  });

  it('should render the submitted support page without the no support option', async () => {
    const controller = new YourSupportController();
    const req = mockRequest({
      userCase: {
        id: CASE_ID,
        state: CaseState.SUBMITTED,
      },
    });
    (req as any).t = jest.fn().mockReturnValue(yourSupportTranslations);
    const res = mockResponse();

    await controller.get(req, res);

    expect(res.render).toHaveBeenCalledWith(
      'your-support',
      expect.objectContaining({
        cancelLink: `${PageUrls.CITIZEN_HUB_BASE}${CASE_ID}${EN}`,
        showNoSupport: false,
      })
    );
  });

  it('should redirect to claimant applications when the support page cannot be accessed', async () => {
    const controller = new YourSupportController();
    const req = mockRequest({
      userCase: {
        id: undefined,
        state: CaseState.SUBMITTED,
      },
    });
    const res = mockResponse();

    await controller.get(req, res);

    expect(res.redirect).toHaveBeenCalledWith(PageUrls.CLAIMANT_APPLICATIONS + EN);
  });

  it('should redirect to claimant applications when support is posted without an accessible case', async () => {
    const controller = new YourSupportController();
    const req = mockRequest({
      body: { reasonableAdjustments: YesOrNo.NO },
      userCase: {
        id: undefined,
        state: CaseState.SUBMITTED,
      },
    });
    const res = mockResponse();

    await controller.post(req, res);

    expect(res.redirect).toHaveBeenCalledWith(PageUrls.CLAIMANT_APPLICATIONS + EN);
  });

  it('should redirect to personal details check when no support is selected for a draft claim', async () => {
    const controller = new YourSupportController();
    const req = mockRequest({
      body: { reasonableAdjustments: YesOrNo.NO },
      userCase: { state: CaseState.AWAITING_SUBMISSION_TO_HMCTS },
    });
    const res = mockResponse();

    await controller.post(req, res);

    expect(handleUpdateDraftCaseMock).toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(PageUrls.PERSONAL_DETAILS_CHECK + EN);
  });

  it('should redirect to the return url when support is changed from check your answers', async () => {
    const controller = new YourSupportController();
    const req = mockRequest({
      body: { reasonableAdjustments: YesOrNo.NO },
      session: { returnUrl: PageUrls.CHECK_ANSWERS + languages.ENGLISH_URL_PARAMETER },
      userCase: { state: CaseState.AWAITING_SUBMISSION_TO_HMCTS },
    });
    const res = mockResponse();

    await controller.post(req, res);

    expect(res.redirect).toHaveBeenCalledWith(PageUrls.CHECK_ANSWERS + languages.ENGLISH_URL_PARAMETER);
    expect(req.session.returnUrl).toBeUndefined();
  });

  it('should redirect back with a required error when no support option is selected', async () => {
    const controller = new YourSupportController();
    const req = mockRequest({
      body: {},
      userCase: { state: CaseState.AWAITING_SUBMISSION_TO_HMCTS },
    });
    const res = mockResponse();

    await controller.post(req, res);

    expect(req.session.errors).toEqual([{ propertyName: 'reasonableAdjustments', errorType: 'required' }]);
    expect(res.redirect).toHaveBeenCalledWith(PageUrls.YOUR_SUPPORT + EN);
  });

  it('should redirect home when CUI starts without returning a journey url', async () => {
    const startJourney = jest.fn().mockResolvedValue({});
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ startJourney } as unknown as CuiService.CUIClient);

    const controller = new YourSupportController({ getOneTimeToken, getToken });
    const req = mockRequest({
      body: { reasonableAdjustments: YesOrNo.YES },
      userCase: {
        id: CASE_ID,
        state: CaseState.SUBMITTED,
      },
    });
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await controller.post(req, res);

    expect(res.redirect).toHaveBeenCalledWith(PageUrls.HOME);
  });

  it('should redirect back to your support when CUI journey startup fails', async () => {
    const startJourney = jest.fn().mockRejectedValue(new Error('CUI unavailable'));
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ startJourney } as unknown as CuiService.CUIClient);

    const controller = new YourSupportController({ getOneTimeToken, getToken });
    const req = mockRequest({
      body: { reasonableAdjustments: YesOrNo.YES },
      userCase: {
        id: CASE_ID,
        state: CaseState.SUBMITTED,
      },
    });
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await controller.post(req, res);

    expect(req.session.errors).toEqual([{ propertyName: 'yourSupportRedirect', errorType: 'required' }]);
    expect(res.redirect).toHaveBeenCalledWith(PageUrls.YOUR_SUPPORT + EN);
  });

  it('should only send CUI-supported existing flag fields when starting a submitted support journey', async () => {
    const startJourney = jest.fn().mockResolvedValue({ url: 'https://localhost:3100/dc/p/journey-id' });
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ startJourney } as unknown as CuiService.CUIClient);

    const controller = new YourSupportController({ getOneTimeToken, getToken });
    const req = mockRequest({
      body: { reasonableAdjustments: YesOrNo.YES },
      session: {
        user: {
          accessToken: 'idam-token',
        },
      },
      userCase: {
        claimantExternalFlags: {
          partyName: 'Jane Doe',
          roleOnCase: 'Claimant',
          groupId: 'ccd-group-id',
          visibility: 'External',
          details: [
            {
              id: 'flag-id',
              value: {
                name: 'Support filling in forms',
                name_cy: 'Cymorth i lenwi ffurflenni',
                dateTimeCreated: '2026-06-23T13:33:58.833Z',
                path: [
                  {
                    id: 'path-id',
                    name: 'Party',
                    extraPathField: 'not sent to CUI',
                  },
                ],
                hearingRelevant: 'No',
                flagCode: 'RA0018',
                status: 'Requested',
                availableExternally: 'Yes',
                flagComment: 'existing comment',
                requestReason: 'not sent to CUI',
              },
            },
          ],
        } as unknown as CaseFlags,
        id: CASE_ID,
        state: CaseState.SUBMITTED,
      },
    });
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await controller.post(req, res);

    expect(startJourney).toHaveBeenCalledWith(
      expect.objectContaining({
        existingFlags: {
          partyName: 'Jane Doe',
          roleOnCase: 'Claimant',
          details: [
            {
              id: 'flag-id',
              value: {
                name: 'Support filling in forms',
                name_cy: 'Cymorth i lenwi ffurflenni',
                dateTimeCreated: '2026-06-23T13:33:58.833Z',
                path: [
                  {
                    id: 'path-id',
                    name: 'Party',
                  },
                ],
                hearingRelevant: 'No',
                flagCode: 'RA0018',
                status: 'Requested',
                availableExternally: 'Yes',
                flagComment: 'existing comment',
              },
            },
          ],
        },
      }),
      {
        idamToken: 'idam-token',
        serviceToken: 's2s-token',
      }
    );
    expect(res.redirect).toHaveBeenCalledWith('https://localhost:3100/dc/p/journey-id');
  });

  it('should use the logged-in user name as party name when starting a CUI journey', async () => {
    const startJourney = jest.fn().mockResolvedValue({ url: 'https://localhost:3100/dc/p/journey-id' });
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ startJourney } as unknown as CuiService.CUIClient);

    const controller = new YourSupportController({ getOneTimeToken, getToken });
    const req = mockRequest({
      body: { reasonableAdjustments: YesOrNo.YES },
      session: {
        user: {
          accessToken: 'idam-token',
          email: 'jane@example.com',
          familyName: 'User',
          givenName: 'Logged-in',
          id: 'user-id',
          isCitizen: true,
        },
      },
      userCase: {
        claimantExternalFlags: {
          partyName: 'Jane Old',
          roleOnCase: 'Claimant',
          details: [],
        },
        firstName: 'Jane',
        id: CASE_ID,
        lastName: 'Current',
        state: CaseState.SUBMITTED,
      },
    });
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await controller.post(req, res);

    expect(startJourney).toHaveBeenCalledWith(
      expect.objectContaining({
        existingFlags: expect.objectContaining({
          partyName: 'Logged-in User',
        }),
      }),
      expect.anything()
    );
    expect(res.redirect).toHaveBeenCalledWith('https://localhost:3100/dc/p/journey-id');
  });

  it('should redirect to the confirmation page after a draft CUI journey is submitted', async () => {
    const claimantExternalFlags = {
      partyName: 'Jane Doe',
      roleOnCase: 'Claimant',
      details: [getSupportFlag()],
    };
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    const getJourneyData = jest.fn().mockResolvedValue({
      action: 'submit',
      correlationId: CASE_ID,
      replacementFlags: claimantExternalFlags,
    });
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ getJourneyData } as unknown as CuiService.CUIClient);

    const controller = new YourSupportController({ getOneTimeToken, getToken });
    const req = mockRequest({
      session: { yourSupportSaveError: true },
      userCase: {
        id: CASE_ID,
        state: CaseState.AWAITING_SUBMISSION_TO_HMCTS,
      },
    });
    req.params = { id: 'journey-id' };
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await controller.callback(req, res);

    expect(getJourneyData).toHaveBeenCalledWith('journey-id', { serviceToken: 's2s-token' });
    expect(handleUpdateDraftCaseMock).toHaveBeenCalledWith(req, expect.anything());
    expect(req.session.userCase.claimantExternalFlags).toEqual({
      ...claimantExternalFlags,
      details: [getCcdSupportFlag()],
    });
    expect(res.redirect).toHaveBeenCalledWith(PageUrls.YOUR_SUPPORT_CONFIRMATION + EN);
    expect(req.session.yourSupportSaveError).toBeUndefined();
  });

  it('should update submitted case flags after a submitted CUI journey is submitted', async () => {
    const claimantExternalFlags = {
      partyName: 'Jane Doe',
      roleOnCase: 'Claimant',
      details: [getSupportFlag()],
    };
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    const getJourneyData = jest.fn().mockResolvedValue({
      action: 'submit',
      correlationId: CASE_ID,
      replacementFlags: claimantExternalFlags,
    });
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ getJourneyData } as unknown as CuiService.CUIClient);

    const controller = new YourSupportController({ getOneTimeToken, getToken });
    const req = mockRequest({
      session: { yourSupportSaveError: true },
      userCase: {
        id: CASE_ID,
        state: CaseState.SUBMITTED,
      },
    });
    req.params = { id: 'journey-id' };
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await controller.callback(req, res);

    expect(handleUpdateDraftCaseMock).not.toHaveBeenCalled();
    expect(handleUpdateSubmittedCaseFlagsMock).toHaveBeenCalledWith(req, expect.anything());
    expect(req.session.userCase.claimantExternalFlags).toEqual({
      ...claimantExternalFlags,
      details: [getCcdSupportFlag()],
    });
    expect(res.redirect).toHaveBeenCalledWith(PageUrls.YOUR_SUPPORT_SUBMITTED_CONFIRMATION + EN);
    expect(req.session.yourSupportSaveError).toBeUndefined();
  });

  it('should redirect back without saving when a submitted CUI callback has no returned flag changes', async () => {
    const existingFlags: CaseFlags = {
      partyName: 'Jane Doe',
      roleOnCase: 'Claimant',
      details: [
        {
          id: 'existing-flag-id',
          value: {
            name: 'Support filling in forms',
            flagCode: 'RA0018',
            status: 'Active',
          },
        },
      ],
    };
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    const getJourneyData = jest.fn().mockResolvedValue({
      action: 'submit',
      correlationId: CASE_ID,
      replacementFlags: {
        roleOnCase: 'Claimant',
        details: [],
      },
      flagsAsSupplied: {
        roleOnCase: 'Claimant',
        details: [],
      },
    });
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ getJourneyData } as unknown as CuiService.CUIClient);

    const controller = new YourSupportController({ getOneTimeToken, getToken });
    const req = mockRequest({
      userCase: {
        claimantExternalFlags: existingFlags,
        id: CASE_ID,
        state: CaseState.SUBMITTED,
      },
      session: {
        returnUrl: PageUrls.CHECK_ANSWERS,
      },
    });
    req.params = { id: 'journey-id' };
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await controller.callback(req, res);

    expect(handleUpdateDraftCaseMock).not.toHaveBeenCalled();
    expect(handleUpdateSubmittedCaseFlagsMock).not.toHaveBeenCalled();
    expect(req.session.userCase.claimantExternalFlags?.details).toEqual(existingFlags.details);
    expect(res.redirect).toHaveBeenCalledWith(PageUrls.CHECK_ANSWERS);
    expect(req.session.returnUrl).toBeUndefined();
  });

  it('should save when only flags as supplied has details', async () => {
    const existingFlag = {
      id: 'existing-flag-id',
      value: {
        name: 'Support filling in forms',
        flagCode: 'RA0018',
        path: getCcdFlagPath(),
        status: 'Active',
      },
    };
    const modifiedExistingFlag = {
      ...existingFlag,
      value: {
        ...existingFlag.value,
        path: getCuiFlagPath(),
        status: 'Inactive',
        flagUpdateComment: 'Updated by CUI',
      },
    };
    const existingFlags: CaseFlags = {
      partyName: 'Jane Doe',
      roleOnCase: 'Claimant',
      details: [existingFlag],
    };
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    const getJourneyData = jest.fn().mockResolvedValue({
      action: 'submit',
      correlationId: CASE_ID,
      replacementFlags: {
        roleOnCase: 'Claimant',
        details: [],
      },
      flagsAsSupplied: {
        partyName: 'Jane Doe',
        roleOnCase: 'Claimant',
        details: [modifiedExistingFlag],
      },
    });
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ getJourneyData } as unknown as CuiService.CUIClient);

    const controller = new YourSupportController({ getOneTimeToken, getToken });
    const req = mockRequest({
      userCase: {
        claimantExternalFlags: existingFlags,
        id: CASE_ID,
        state: CaseState.SUBMITTED,
      },
    });
    req.params = { id: 'journey-id' };
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await controller.callback(req, res);

    expect(handleUpdateSubmittedCaseFlagsMock).toHaveBeenCalledWith(req, expect.anything());
    expect(req.session.userCase.claimantExternalFlags?.details).toEqual([
      {
        ...modifiedExistingFlag,
        value: {
          ...modifiedExistingFlag.value,
          path: getCcdFlagPath(),
        },
      },
    ]);
    expect(res.redirect).toHaveBeenCalledWith(PageUrls.YOUR_SUPPORT_SUBMITTED_CONFIRMATION + EN);
  });

  it('should save supplied flag changes with replacement flags', async () => {
    const existingFlag = {
      id: 'existing-flag-id',
      value: {
        name: 'Support filling in forms',
        flagCode: 'RA0018',
        path: getCcdFlagPath(),
        status: 'Active',
      },
    };
    const modifiedExistingFlag = {
      ...existingFlag,
      value: {
        ...existingFlag.value,
        path: getCuiFlagPath(),
        status: 'Inactive',
        flagUpdateComment: 'Updated by CUI',
      },
    };
    const newFlag = {
      value: {
        name: 'Screen reader support',
        flagCode: 'RA0042',
        path: getCuiFlagPath(),
        status: 'Active',
      },
    };
    const existingFlags: CaseFlags = {
      partyName: 'Jane Doe',
      roleOnCase: 'Claimant',
      details: [existingFlag],
    };
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    const getJourneyData = jest.fn().mockResolvedValue({
      action: 'submit',
      correlationId: CASE_ID,
      replacementFlags: {
        partyName: 'Jane Doe',
        roleOnCase: 'Claimant',
        details: [newFlag],
      },
      flagsAsSupplied: {
        partyName: 'Jane Doe',
        roleOnCase: 'Claimant',
        details: [modifiedExistingFlag],
      },
    });
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ getJourneyData } as unknown as CuiService.CUIClient);

    const controller = new YourSupportController({ getOneTimeToken, getToken });
    const req = mockRequest({
      userCase: {
        claimantExternalFlags: existingFlags,
        id: CASE_ID,
        state: CaseState.SUBMITTED,
      },
    });
    req.params = { id: 'journey-id' };
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await controller.callback(req, res);

    expect(handleUpdateSubmittedCaseFlagsMock).toHaveBeenCalledWith(req, expect.anything());
    expect(req.session.userCase.claimantExternalFlags?.details).toEqual([
      {
        ...modifiedExistingFlag,
        value: {
          ...modifiedExistingFlag.value,
          path: getCcdFlagPath(),
        },
      },
      {
        ...newFlag,
        value: {
          ...newFlag.value,
          path: getCcdFlagPath(),
        },
      },
    ]);
    expect(res.redirect).toHaveBeenCalledWith(PageUrls.YOUR_SUPPORT_SUBMITTED_CONFIRMATION + EN);
  });

  it('should append replacement flags without overwriting existing flag nodes', async () => {
    const existingFlag = {
      id: 'existing-flag-id',
      value: {
        name: 'Support filling in forms',
        flagCode: 'RA0018',
        path: getCcdFlagPath(),
        status: 'Active',
      },
    };
    const replacementFlag = {
      value: {
        name: 'Support filling in forms',
        flagCode: 'RA0018',
        path: getCuiFlagPath(),
        status: 'Active',
      },
    };
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    const getJourneyData = jest.fn().mockResolvedValue({
      action: 'submit',
      correlationId: CASE_ID,
      replacementFlags: {
        roleOnCase: 'Claimant',
        details: [replacementFlag],
      },
    });
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ getJourneyData } as unknown as CuiService.CUIClient);

    const controller = new YourSupportController({ getOneTimeToken, getToken });
    const req = mockRequest({
      userCase: {
        claimantExternalFlags: {
          partyName: 'Jane Doe',
          roleOnCase: 'Claimant',
          details: [existingFlag],
        },
        id: CASE_ID,
        state: CaseState.AWAITING_SUBMISSION_TO_HMCTS,
      },
    });
    req.params = { id: 'journey-id' };
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await controller.callback(req, res);

    expect(req.session.userCase.claimantExternalFlags?.details).toEqual([
      existingFlag,
      {
        ...replacementFlag,
        value: {
          ...replacementFlag.value,
          path: getCcdFlagPath(),
        },
      },
    ]);
    expect(res.redirect).toHaveBeenCalledWith(PageUrls.YOUR_SUPPORT_CONFIRMATION + EN);
  });

  it('should replace existing flags that have the same id as a replacement flag', async () => {
    const existingFlag = {
      id: 'same-flag-id',
      value: {
        name: 'Support filling in forms',
        flagCode: 'RA0018',
        path: getCcdFlagPath(),
        status: 'Active',
      },
    };
    const replacementFlag = {
      id: 'same-flag-id',
      value: {
        name: 'Support filling in forms',
        flagCode: 'RA0018',
        path: getCuiFlagPath(),
        status: 'Inactive',
        flagUpdateComment: 'Updated in CUI',
      },
    };
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    const getJourneyData = jest.fn().mockResolvedValue({
      action: 'submit',
      correlationId: CASE_ID,
      replacementFlags: {
        roleOnCase: 'Claimant',
        details: [replacementFlag],
      },
    });
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ getJourneyData } as unknown as CuiService.CUIClient);

    const controller = new YourSupportController({ getOneTimeToken, getToken });
    const req = mockRequest({
      userCase: {
        claimantExternalFlags: {
          partyName: 'Jane Doe',
          roleOnCase: 'Claimant',
          details: [existingFlag],
        },
        id: CASE_ID,
        state: CaseState.AWAITING_SUBMISSION_TO_HMCTS,
      },
    });
    req.params = { id: 'journey-id' };
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await controller.callback(req, res);

    expect(req.session.userCase.claimantExternalFlags?.details).toEqual([
      {
        ...replacementFlag,
        value: {
          ...replacementFlag.value,
          path: getCcdFlagPath(),
        },
      },
    ]);
    expect(res.redirect).toHaveBeenCalledWith(PageUrls.YOUR_SUPPORT_CONFIRMATION + EN);
  });

  it('should return to the claim steps list without saving flags when a draft CUI journey is cancelled', async () => {
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    const getJourneyData = jest.fn().mockResolvedValue({
      action: 'cancel',
      correlationId: CASE_ID,
      replacementFlags: {
        roleOnCase: 'Claimant',
        details: [getSupportFlag()],
      },
    });
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ getJourneyData } as unknown as CuiService.CUIClient);

    const controller = new YourSupportController({ getOneTimeToken, getToken });
    const req = mockRequest({
      session: { returnUrl: PageUrls.CHECK_ANSWERS, yourSupportSaveError: true },
      userCase: {
        id: CASE_ID,
        state: CaseState.AWAITING_SUBMISSION_TO_HMCTS,
      },
    });
    req.params = { id: 'journey-id' };
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await controller.callback(req, res);

    expect(handleUpdateDraftCaseMock).not.toHaveBeenCalled();
    expect(handleUpdateSubmittedCaseFlagsMock).not.toHaveBeenCalled();
    expect(req.session.returnUrl).toBeUndefined();
    expect(req.session.yourSupportSaveError).toBeUndefined();
    expect(res.redirect).toHaveBeenCalledWith(PageUrls.CLAIM_STEPS + EN);
  });

  it('should return to the represented claimant list when a represented draft CUI journey is cancelled', async () => {
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    const getJourneyData = jest.fn().mockResolvedValue({
      action: 'cancel',
      correlationId: CASE_ID,
      replacementFlags: undefined,
    });
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ getJourneyData } as unknown as CuiService.CUIClient);

    const controller = new YourSupportController({ getOneTimeToken, getToken });
    const req = mockRequest({
      session: { yourSupportSaveError: true },
      userCase: {
        id: CASE_ID,
        state: CaseState.AWAITING_SUBMISSION_TO_HMCTS,
        claimantRepresentedQuestion: YesOrNo.YES,
      },
    });
    req.params = { id: 'journey-id' };
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await controller.callback(req, res);

    expect(handleUpdateDraftCaseMock).not.toHaveBeenCalled();
    expect(handleUpdateSubmittedCaseFlagsMock).not.toHaveBeenCalled();
    expect(req.session.yourSupportSaveError).toBeUndefined();
    expect(res.redirect).toHaveBeenCalledWith(PageUrls.CLAIM_STEPS_NON_HMCTS + EN);
  });

  it('should return to the citizen hub without saving flags when a submitted CUI journey is cancelled', async () => {
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    const getJourneyData = jest.fn().mockResolvedValue({
      action: 'cancel',
      correlationId: CASE_ID,
      replacementFlags: undefined,
    });
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ getJourneyData } as unknown as CuiService.CUIClient);

    const controller = new YourSupportController({ getOneTimeToken, getToken });
    const req = mockRequest({
      session: { returnUrl: PageUrls.CHECK_ANSWERS, yourSupportSaveError: true },
      userCase: {
        id: CASE_ID,
        state: CaseState.SUBMITTED,
      },
    });
    req.params = { id: 'journey-id' };
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await controller.callback(req, res);

    expect(handleUpdateDraftCaseMock).not.toHaveBeenCalled();
    expect(handleUpdateSubmittedCaseFlagsMock).not.toHaveBeenCalled();
    expect(req.session.returnUrl).toBeUndefined();
    expect(req.session.yourSupportSaveError).toBeUndefined();
    expect(res.redirect).toHaveBeenCalledWith(`${PageUrls.CITIZEN_HUB_BASE}${CASE_ID}${EN}`);
  });

  it('should return to claim steps when CUI journey correlation does not match the case', async () => {
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    const getJourneyData = jest.fn().mockResolvedValue({
      action: 'submit',
      correlationId: 'different-case-id',
      replacementFlags: {
        roleOnCase: 'Claimant',
        details: [getSupportFlag()],
      },
    });
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ getJourneyData } as unknown as CuiService.CUIClient);

    const controller = new YourSupportController({ getOneTimeToken, getToken });
    const req = mockRequest({
      session: { returnUrl: PageUrls.CHECK_ANSWERS },
      userCase: {
        id: CASE_ID,
        state: CaseState.AWAITING_SUBMISSION_TO_HMCTS,
      },
    });
    req.params = { id: 'journey-id' };
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await controller.callback(req, res);

    expect(handleUpdateDraftCaseMock).not.toHaveBeenCalled();
    expect(handleUpdateSubmittedCaseFlagsMock).not.toHaveBeenCalled();
    expect(req.session.returnUrl).toBeUndefined();
    expect(req.session.yourSupportSaveError).toBe(true);
    expect(res.redirect).toHaveBeenCalledWith(PageUrls.CLAIM_STEPS + EN);
  });

  it.each([
    {
      name: 'draft claim',
      state: CaseState.AWAITING_SUBMISSION_TO_HMCTS,
      represented: YesOrNo.NO,
      languageParam: '',
      redirectUrl: PageUrls.CLAIM_STEPS + EN,
    },
    {
      name: 'represented draft claim in Welsh',
      state: CaseState.AWAITING_SUBMISSION_TO_HMCTS,
      represented: YesOrNo.YES,
      languageParam: languages.WELSH_URL_PARAMETER,
      redirectUrl: PageUrls.CLAIM_STEPS_NON_HMCTS + languages.WELSH_URL_PARAMETER,
    },
    {
      name: 'submitted case',
      state: CaseState.SUBMITTED,
      represented: YesOrNo.NO,
      languageParam: '',
      redirectUrl: `${PageUrls.CITIZEN_HUB_BASE}${CASE_ID}${EN}`,
    },
  ])('should return to the list page for a $name when CUI data retrieval fails', async caseData => {
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    const getJourneyData = jest.fn().mockRejectedValue(new Error('CUI unavailable'));
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ getJourneyData } as unknown as CuiService.CUIClient);
    const originalFlags = { roleOnCase: 'Claimant', details: [getCcdSupportFlag()] };
    const req = mockRequest({
      session: { returnUrl: PageUrls.CHECK_ANSWERS },
      userCase: {
        id: CASE_ID,
        state: caseData.state,
        claimantRepresentedQuestion: caseData.represented,
        claimantExternalFlags: originalFlags,
      },
    });
    req.params = { id: 'journey-id' };
    req.url = '/your-support/journey-id' + caseData.languageParam;
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await new YourSupportController({ getOneTimeToken, getToken }).callback(req, res);

    expect(handleUpdateDraftCaseMock).not.toHaveBeenCalled();
    expect(handleUpdateSubmittedCaseFlagsMock).not.toHaveBeenCalled();
    expect(req.session.userCase.claimantExternalFlags).toEqual(originalFlags);
    expect(req.session.returnUrl).toBeUndefined();
    expect(req.session.yourSupportSaveError).toBe(true);
    expect(res.redirect).toHaveBeenCalledWith(caseData.redirectUrl);
  });

  it.each([
    {
      name: 'draft claim',
      id: CASE_ID,
      state: CaseState.AWAITING_SUBMISSION_TO_HMCTS,
      redirectUrl: PageUrls.CLAIM_STEPS + EN,
    },
    { name: 'missing case', id: undefined, state: undefined, redirectUrl: PageUrls.CLAIMANT_APPLICATIONS + EN },
  ])('should return to the list page for a $name when the feature check throws', async caseData => {
    jest.spyOn(CuiYourSupportFeatureModule, 'getCuiYourSupportFeature').mockReturnValue({
      isEnabled: jest.fn().mockRejectedValue(new Error('Feature check unavailable')),
    } as unknown as CuiYourSupportFeatureModule.CuiYourSupportFeature);
    const getJourneyData = jest.fn();
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ getJourneyData } as unknown as CuiService.CUIClient);
    const req = mockRequest({
      session: { returnUrl: PageUrls.CHECK_ANSWERS },
      userCase: { id: caseData.id, state: caseData.state },
    });
    const res = mockResponse();

    await new YourSupportController().callback(req, res);

    expect(getJourneyData).not.toHaveBeenCalled();
    expect(handleUpdateDraftCaseMock).not.toHaveBeenCalled();
    expect(handleUpdateSubmittedCaseFlagsMock).not.toHaveBeenCalled();
    expect(req.session.returnUrl).toBeUndefined();
    expect(req.session.yourSupportSaveError).toBe(true);
    expect(res.redirect).toHaveBeenCalledWith(caseData.redirectUrl);
  });

  it('should redirect back without saving when a submitted CUI journey has no replacement flags', async () => {
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    const getJourneyData = jest.fn().mockResolvedValue({
      action: 'submit',
      correlationId: CASE_ID,
      replacementFlags: undefined,
    });
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ getJourneyData } as unknown as CuiService.CUIClient);

    const controller = new YourSupportController({ getOneTimeToken, getToken });
    const req = mockRequest({
      session: { yourSupportSaveError: true },
      userCase: {
        id: CASE_ID,
        state: CaseState.SUBMITTED,
      },
    });
    req.params = { id: 'journey-id' };
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await controller.callback(req, res);

    expect(handleUpdateDraftCaseMock).not.toHaveBeenCalled();
    expect(handleUpdateSubmittedCaseFlagsMock).not.toHaveBeenCalled();
    expect(req.session.yourSupportSaveError).toBeUndefined();
    expect(res.redirect).toHaveBeenCalledWith(`${PageUrls.CITIZEN_HUB_BASE}${CASE_ID}${EN}`);
  });

  it('should redirect back to claim steps when replacement flags cannot be saved to a draft case', async () => {
    handleUpdateDraftCaseMock.mockImplementationOnce(async req => {
      req.session.userCase.updateDraftCaseError = 'Unable to save draft';
      req.session.returnUrl = '/not-found';
    });
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    const getJourneyData = jest.fn().mockResolvedValue({
      action: 'submit',
      correlationId: CASE_ID,
      replacementFlags: {
        roleOnCase: 'Claimant',
        details: [getSupportFlag()],
      },
    });
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ getJourneyData } as unknown as CuiService.CUIClient);

    const controller = new YourSupportController({ getOneTimeToken, getToken });
    const req = mockRequest({
      userCase: {
        id: CASE_ID,
        state: CaseState.AWAITING_SUBMISSION_TO_HMCTS,
        claimantExternalFlags: {
          roleOnCase: 'Claimant',
          details: [],
        },
      },
      session: { returnUrl: PageUrls.CHECK_ANSWERS + languages.ENGLISH_URL_PARAMETER },
    });
    req.params = { id: 'journey-id' };
    req.url = '/your-support/journey-id' + languages.ENGLISH_URL_PARAMETER;
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await controller.callback(req, res);

    expect(req.session.returnUrl).toBeUndefined();
    expect(req.session.yourSupportSaveError).toBe(true);
    expect(req.session.userCase.updateDraftCaseError).toBeUndefined();
    expect(req.session.userCase.claimantExternalFlags?.details).toEqual([]);
    expect(res.redirect).toHaveBeenCalledWith(PageUrls.CLAIM_STEPS + languages.ENGLISH_URL_PARAMETER);
  });

  it.each([
    {
      name: 'represented draft claim',
      state: CaseState.AWAITING_SUBMISSION_TO_HMCTS,
      represented: YesOrNo.YES,
      redirectUrl: PageUrls.CLAIM_STEPS_NON_HMCTS + EN,
    },
    {
      name: 'submitted case',
      state: CaseState.SUBMITTED,
      represented: YesOrNo.NO,
      redirectUrl: `${PageUrls.CITIZEN_HUB_BASE}${CASE_ID}${EN}`,
    },
  ])('should restore support flags and return to the list page for a $name when saving throws', async caseData => {
    const updateCaseMock =
      caseData.state === CaseState.AWAITING_SUBMISSION_TO_HMCTS
        ? handleUpdateDraftCaseMock
        : handleUpdateSubmittedCaseFlagsMock;
    updateCaseMock.mockRejectedValueOnce(new Error('Unable to save support flags'));
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    const getJourneyData = jest.fn().mockResolvedValue({
      action: 'submit',
      correlationId: CASE_ID,
      replacementFlags: { roleOnCase: 'Claimant', details: [getSupportFlag()] },
    });
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ getJourneyData } as unknown as CuiService.CUIClient);
    const originalFlags: CaseFlags = { roleOnCase: 'Claimant', details: [] };
    const req = mockRequest({
      session: { returnUrl: PageUrls.CHECK_ANSWERS },
      userCase: {
        id: CASE_ID,
        state: caseData.state,
        claimantRepresentedQuestion: caseData.represented,
        claimantExternalFlags: originalFlags,
      },
    });
    req.params = { id: 'journey-id' };
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await new YourSupportController({ getOneTimeToken, getToken }).callback(req, res);

    expect(updateCaseMock).toHaveBeenCalledTimes(1);
    expect(req.session.userCase.claimantExternalFlags).toEqual(originalFlags);
    expect(req.session.returnUrl).toBeUndefined();
    expect(req.session.yourSupportSaveError).toBe(true);
    expect(res.redirect).toHaveBeenCalledWith(caseData.redirectUrl);
  });

  it('should render the draft support confirmation page', async () => {
    const controller = new YourSupportController();
    const req = mockRequest({
      userCase: {
        id: CASE_ID,
        state: CaseState.AWAITING_SUBMISSION_TO_HMCTS,
      },
    });
    (req as any).t = jest.fn().mockReturnValue(confirmationTranslations);
    const res = mockResponse();

    await controller.confirmation(req, res);

    expect(res.render).toHaveBeenCalledWith(
      'your-support-confirmation',
      expect.objectContaining({
        buttonText: confirmationTranslations.buttonText,
        link: PageUrls.PERSONAL_DETAILS_CHECK + EN,
        saveForLater: confirmationTranslations.saveForLater,
        saveForLaterLink: PageUrls.CLAIM_SAVED + EN,
      })
    );
  });

  it('should render the draft support confirmation page with the claim steps return url', async () => {
    const controller = new YourSupportController();
    const req = mockRequest({
      session: {
        returnUrl: PageUrls.CLAIM_STEPS,
      },
      userCase: {
        id: CASE_ID,
        state: CaseState.AWAITING_SUBMISSION_TO_HMCTS,
      },
    });
    (req as any).t = jest.fn().mockReturnValue(confirmationTranslations);
    const res = mockResponse();

    await controller.confirmation(req, res);

    expect(res.render).toHaveBeenCalledWith(
      'your-support-confirmation',
      expect.objectContaining({
        link: PageUrls.CLAIM_STEPS,
      })
    );
    expect(req.session.returnUrl).toBeUndefined();
  });

  it('should render the submitted support confirmation page', async () => {
    const controller = new YourSupportController();
    const req = mockRequest({
      userCase: {
        id: CASE_ID,
        state: CaseState.SUBMITTED,
      },
    });
    (req as any).t = jest.fn().mockReturnValue(submittedConfirmationTranslations);
    const res = mockResponse();

    await controller.submittedConfirmation(req, res);

    expect(res.render).toHaveBeenCalledWith(
      'your-support-submitted-confirmation',
      expect.objectContaining({
        buttonText: submittedConfirmationTranslations.buttonText,
        link: `${PageUrls.CITIZEN_HUB_BASE}${CASE_ID}${EN}`,
      })
    );
  });

  it('should use the claimant name as party name when CUI replacement flags do not include one', async () => {
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    const getJourneyData = jest.fn().mockResolvedValue({
      action: 'submit',
      correlationId: CASE_ID,
      replacementFlags: {
        roleOnCase: 'Claimant',
        details: [getSupportFlag()],
      },
    });
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ getJourneyData } as unknown as CuiService.CUIClient);

    const controller = new YourSupportController({ getOneTimeToken, getToken });
    const req = mockRequest({
      userCase: {
        firstName: 'Jane',
        id: CASE_ID,
        lastName: 'Doe',
        state: CaseState.AWAITING_SUBMISSION_TO_HMCTS,
      },
    });
    req.params = { id: 'journey-id' };
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await controller.callback(req, res);

    expect(req.session.userCase.claimantExternalFlags).toEqual({
      partyName: 'Jane Doe',
      roleOnCase: 'Claimant',
      details: [getCcdSupportFlag()],
    });
  });

  it('should use the current claimant name when existing flags have an old party name', async () => {
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    const getJourneyData = jest.fn().mockResolvedValue({
      action: 'submit',
      correlationId: CASE_ID,
      replacementFlags: {
        roleOnCase: 'Claimant',
        details: [getSupportFlag()],
      },
    });
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ getJourneyData } as unknown as CuiService.CUIClient);

    const controller = new YourSupportController({ getOneTimeToken, getToken });
    const req = mockRequest({
      userCase: {
        claimantExternalFlags: {
          partyName: 'Jane Old',
          roleOnCase: 'Claimant',
          details: [],
        },
        firstName: 'Jane',
        id: CASE_ID,
        lastName: 'Current',
        state: CaseState.AWAITING_SUBMISSION_TO_HMCTS,
      },
    });
    req.params = { id: 'journey-id' };
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await controller.callback(req, res);

    expect(req.session.userCase.claimantExternalFlags?.partyName).toBe('Jane Current');
  });

  it('should use the logged-in user name as party name when case name is not available', async () => {
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    const getJourneyData = jest.fn().mockResolvedValue({
      action: 'submit',
      correlationId: CASE_ID,
      replacementFlags: {
        roleOnCase: 'Claimant',
        details: [getSupportFlag()],
      },
    });
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ getJourneyData } as unknown as CuiService.CUIClient);

    const controller = new YourSupportController({ getOneTimeToken, getToken });
    const req = mockRequest({
      session: {
        user: {
          accessToken: 'idam-token',
          email: 'jane@example.com',
          familyName: 'User',
          givenName: 'Logged-in',
          id: 'user-id',
          isCitizen: true,
        },
      },
      userCase: {
        id: CASE_ID,
        state: CaseState.AWAITING_SUBMISSION_TO_HMCTS,
      },
    });
    req.params = { id: 'journey-id' };
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await controller.callback(req, res);

    expect(req.session.userCase.claimantExternalFlags?.partyName).toBe('Logged-in User');
  });

  it('should use Claimant as party name when no name is available', async () => {
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    const getJourneyData = jest.fn().mockResolvedValue({
      action: 'submit',
      correlationId: CASE_ID,
      replacementFlags: {
        roleOnCase: 'Claimant',
        details: [getSupportFlag()],
      },
    });
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ getJourneyData } as unknown as CuiService.CUIClient);

    const controller = new YourSupportController({ getOneTimeToken, getToken });
    const req = mockRequest({
      userCase: {
        id: CASE_ID,
        state: CaseState.AWAITING_SUBMISSION_TO_HMCTS,
      },
    });
    req.params = { id: 'journey-id' };
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await controller.callback(req, res);

    expect(req.session.userCase.claimantExternalFlags?.partyName).toBe('Claimant');
  });

  it('should use the logged-in user name before the session claimant name', async () => {
    const getOneTimeToken = jest.fn();
    const getToken = jest.fn().mockResolvedValue('s2s-token');
    const getJourneyData = jest.fn().mockResolvedValue({
      action: 'submit',
      correlationId: CASE_ID,
      replacementFlags: {
        roleOnCase: 'Claimant',
        details: [getSupportFlag()],
      },
    });
    jest.spyOn(CuiService, 'getCuiService').mockReturnValue({ getJourneyData } as unknown as CuiService.CUIClient);

    const controller = new YourSupportController({ getOneTimeToken, getToken });
    const req = mockRequest({
      session: {
        claimantFirstName: 'Session',
        claimantLastName: 'Claimant',
        user: {
          accessToken: 'idam-token',
          email: 'jane@example.com',
          familyName: 'User',
          givenName: 'Logged-in',
          id: 'user-id',
          isCitizen: true,
        },
      },
      userCase: {
        id: CASE_ID,
        state: CaseState.AWAITING_SUBMISSION_TO_HMCTS,
      },
    });
    req.params = { id: 'journey-id' };
    req.headers = { 'x-forwarded-host': 'localhost:3002' };
    req.app = { locals: {} } as typeof req.app;
    const res = mockResponse();

    await controller.callback(req, res);

    expect(req.session.userCase.claimantExternalFlags?.partyName).toBe('Logged-in User');
  });
});
