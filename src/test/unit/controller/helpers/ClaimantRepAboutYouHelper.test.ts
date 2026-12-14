import { Form } from '../../../../main/components/form/form';
import { isFieldFilledIn } from '../../../../main/components/form/validator';
import * as CaseHelpers from '../../../../main/controllers/helpers/CaseHelpers';
import { handleRepAboutYouPostLogic } from '../../../../main/controllers/helpers/ClaimantRepAboutYouHelper';
import { PageUrls, languages } from '../../../../main/definitions/constants';
import { FormContent, FormFields } from '../../../../main/definitions/form';
import { mockLogger } from '../../mocks/mockLogger';
import { mockRequest } from '../../mocks/mockRequest';
import { mockResponse } from '../../mocks/mockResponse';

const CASE_ID = '1234567890123456';

const formContent: FormContent = {
  fields: {
    representativeName: {
      id: 'representativeName',
      name: 'representativeName',
      type: 'text',
      validator: isFieldFilledIn,
    },
  },
};

describe('ClaimantRepAboutYouHelper handleRepAboutYouPostLogic', () => {
  const form = new Form(<FormFields>formContent.fields);

  beforeEach(() => {
    jest.spyOn(CaseHelpers, 'handleUpdateClaimantRepAboutYou').mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should redirect to the postcode select page when that destination is requested', async () => {
    const req = mockRequest({
      body: { representativeName: 'Wolfie Smith' },
      session: { userCase: { id: CASE_ID, representativeName: 'Wolfie Smith' } },
    });
    req.session.repAboutYouCaseId = CASE_ID;
    const res = mockResponse();

    await handleRepAboutYouPostLogic(req, res, form, mockLogger, PageUrls.REPRESENTATIVE_POSTCODE_SELECT);

    expect(res.redirect).toHaveBeenCalledWith(
      PageUrls.REPRESENTATIVE_POSTCODE_SELECT + languages.ENGLISH_URL_PARAMETER
    );
    expect(CaseHelpers.handleUpdateClaimantRepAboutYou).not.toHaveBeenCalled();
  });

  it('should ignore an unvalidated redirect url and send the user to about you', async () => {
    const req = mockRequest({
      body: { representativeName: 'Wolfie Smith' },
      session: { userCase: { id: CASE_ID, representativeName: 'Wolfie Smith' } },
    });
    req.session.repAboutYouCaseId = CASE_ID;
    const res = mockResponse();

    await handleRepAboutYouPostLogic(req, res, form, mockLogger, 'https://example.test');

    expect(res.redirect).toHaveBeenCalledWith(
      `${PageUrls.CLAIMANT_REP_ABOUT_YOU_BASE}${CASE_ID}${languages.ENGLISH_URL_PARAMETER}`
    );
  });

  it('should persist and redirect to about you when persistToApi is true', async () => {
    const req = mockRequest({
      body: { representativeName: 'Wolfie Smith' },
      session: { userCase: { id: CASE_ID, representativeName: 'Wolfie Smith' } },
    });
    req.session.repAboutYouCaseId = CASE_ID;
    const res = mockResponse();

    await handleRepAboutYouPostLogic(req, res, form, mockLogger, PageUrls.CLAIMANT_REP_ABOUT_YOU, true);

    expect(CaseHelpers.handleUpdateClaimantRepAboutYou).toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(
      `${PageUrls.CLAIMANT_REP_ABOUT_YOU_BASE}${CASE_ID}${languages.ENGLISH_URL_PARAMETER}`
    );
  });

  it('should fall back to claimant applications when the case id is not 16 digits', async () => {
    const req = mockRequest({
      body: { representativeName: 'Wolfie Smith' },
      session: { userCase: { id: 'not-a-case-id', representativeName: 'Wolfie Smith' } },
    });
    req.session.repAboutYouCaseId = 'not-a-case-id';
    const res = mockResponse();

    await handleRepAboutYouPostLogic(req, res, form, mockLogger, PageUrls.CLAIMANT_REP_ABOUT_YOU, true);

    expect(res.redirect).toHaveBeenCalledWith(PageUrls.CLAIMANT_APPLICATIONS);
  });
});
