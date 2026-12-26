using { student as db } from '../db/schema';

@path: '/odata/v4/admin'
service AdminService {
  @UI.LineItem: [{Value: userID}, {Value: userName}, {Value: defalut}, {Value: delFlag}]
  entity Users as projection on db.User;
  @UI.LineItem: [{Value: courseID}, {Value: courseName}, {Value: delFlag}]
  entity Courses as projection on db.course { key courseID, courseName, defalut, delFlag };

  @UI.LineItem: [{Value: courseID}, {Value: categoryID}, {Value: categoryName}, {Value: delFlag}]
  entity Categories as projection on db.category { key courseID, key categoryID, categoryName, defalut, delFlag };

  @UI.LineItem: [{Value: categoryID2}, {Value: categoryName}, {Value: defalut}, {Value: delFlag}]
  entity Categories2 as projection on db.category2;

  @UI.LineItem: [{Value: statusID}, {Value: statusName}, {Value: defalut}, {Value: delFlag}]
  entity Statuses as projection on db.status { key statusID, statusName, defalut, delFlag };

  @UI.LineItem: [{Value: problemID}, {Value: detailNo}, {Value: reviewDate}, {Value: reviewTime}, {Value: status}]
  entity ReviewHistories as projection on db.reviewHistory;
  @UI.LineItem: [{Value: courseID}, {Value: reviewRound}, {Value: startDays}, {Value: standardDays}]
  entity ReviewRules as projection on db.reviewRule;

  @Capabilities.InsertRestrictions.Insertable: false
  @UI.LineItem: [{Value: problemID}, {Value: userID}, {Value: courseID}, {Value: categoryID}, {Value: categoryID2}, {Value: commTxt}, {Value: status}, {Value: reviewCnt}, {Value: createDate}, {Value: lastStudy}, {Value: studyHistory}, {Value: reviewRound}, {Value: reviewStartDate}, {Value: reviewStandardDate}, {Value: problemPath}, {Value: answerPath}, { $Type: 'UI.DataFieldForAction', Label: '説明を更新', Action: 'AdminService.updateDescription', InvocationGrouping: #Isolated }, { $Type: 'UI.DataFieldForAction', Label: '初期化', Action: 'AdminService.resetReview', InvocationGrouping: #Isolated }]
  entity Problems as projection on db.problemLst {
    key problemID, userID, courseID, categoryID, categoryID2, commTxt, status, reviewCnt, createDate, lastStudy, studyHistory, reviewRound, reviewStartDate, reviewStandardDate,
    problemPath, answerPath,
    virtual problemImageUrl : String(200),
    virtual answerImageUrl : String(200)
  } actions {
    @Common.SideEffects: { TargetProperties: ['in/commTxt'] }
    action updateDescription(@title: '説明' description: String(10000)) returns Problems;
    @Common.SideEffects: { TargetProperties: ['in/reviewCnt', 'in/studyHistory'] }
    action resetReview() returns Problems;
    @Common.SideEffects: { TargetProperties: ['in/userID','in/courseID','in/categoryID','in/categoryID2','in/commTxt','in/status','in/reviewCnt','in/createDate','in/lastStudy','in/studyHistory','in/reviewRound','in/reviewStartDate','in/reviewStandardDate','in/problemPath','in/answerPath','in/problemImageUrl','in/answerImageUrl'] }
    action editProblem(
      @title: 'ユーザー' @UI.ParameterDefaultValue: in.userID userID: String(1),
      @title: '科目' @UI.ParameterDefaultValue: in.courseID courseID: String(10),
      @title: '分類' @UI.ParameterDefaultValue: in.categoryID categoryID: String(10),
      @title: '分類2' @UI.ParameterDefaultValue: in.categoryID2 categoryID2: String(10),
      @title: '説明' @UI.ParameterDefaultValue: in.commTxt commTxt: LargeString,
      @title: 'ステータス' @UI.ParameterDefaultValue: in.status status: String(10),
      @title: '復習回数' @UI.ParameterDefaultValue: in.reviewCnt reviewCnt: Integer,
      @title: '登録日付' @UI.ParameterDefaultValue: in.createDate createDate: Date,
      @title: '最後復習' @UI.ParameterDefaultValue: in.lastStudy lastStudy: Date,
      @title: '復習履歴' @UI.ParameterDefaultValue: in.studyHistory studyHistory: LargeString,
      @title: '復習回目' @UI.ParameterDefaultValue: in.reviewRound reviewRound: Integer,
      @title: '復習開始日' @UI.ParameterDefaultValue: in.reviewStartDate reviewStartDate: Date,
      @title: '復習標準日' @UI.ParameterDefaultValue: in.reviewStandardDate reviewStandardDate: Date,
      @title: '問題画像パス' @UI.ParameterDefaultValue: in.problemPath problemPath: String(500),
      @title: '回答画像パス' @UI.ParameterDefaultValue: in.answerPath answerPath: String(500)
    ) returns Problems;
  };
}

annotate AdminService.Courses with @(
  UI.Facets: [{ $Type: 'UI.ReferenceFacet', Label: '科目', Target: '@UI.FieldGroup#General' }],
  UI.FieldGroup#General: { Data: [{ Value: courseID }, { Value: courseName }, { Value: defalut }, { Value: delFlag }] }
);
annotate AdminService.Categories with @(
  UI.Facets: [{ $Type: 'UI.ReferenceFacet', Label: '分類', Target: '@UI.FieldGroup#General' }],
  UI.FieldGroup#General: { Data: [{ Value: courseID }, { Value: categoryID }, { Value: categoryName }, { Value: defalut }, { Value: delFlag }] }
);
annotate AdminService.Statuses with @(
  UI.Facets: [{ $Type: 'UI.ReferenceFacet', Label: 'ステータス', Target: '@UI.FieldGroup#General' }],
  UI.FieldGroup#General: { Data: [{ Value: statusID }, { Value: statusName }, { Value: defalut }, { Value: delFlag }] }
);
annotate AdminService.Problems with @(
  UI.PresentationVariant: { SortOrder: [{ Property: createDate, Descending: true }], Visualizations: ['@UI.LineItem'] },
  UI.Identification: [{ $Type: 'UI.DataFieldForAction', Label: '編集', Action: 'AdminService.editProblem' }],
  UI.SelectionFields: [problemID, userID, courseID, categoryID, categoryID2, commTxt, status, reviewCnt, createDate, lastStudy, studyHistory, reviewRound, reviewStartDate, reviewStandardDate, problemPath, answerPath],
  UI.Facets: [{ $Type: 'UI.ReferenceFacet', Label: '問題', Target: '@UI.FieldGroup#General' }, { $Type: 'UI.ReferenceFacet', Label: '写真', Target: '@UI.FieldGroup#Images' }],
  UI.FieldGroup#General: { Data: [{ Value: problemID }, { Value: userID }, { Value: courseID }, { Value: categoryID }, { Value: categoryID2 }, { Value: commTxt }, { Value: status }, { Value: reviewCnt }, { Value: createDate }, { Value: lastStudy }, { Value: studyHistory }, { Value: reviewRound }, { Value: reviewStartDate }, { Value: reviewStandardDate }, { Value: problemPath }, { Value: answerPath }] },
  UI.FieldGroup#Images: { Data: [{ Value: problemImageUrl }, { Value: answerImageUrl }] }
);

annotate AdminService.Problems with {
  problemID @title: '問題ID';
  userID @title: 'ユーザー' @Common.ValueList: {
    Label: 'ユーザー', CollectionPath: 'Users', SearchSupported: false,
    Parameters: [
      { $Type: 'Common.ValueListParameterInOut', LocalDataProperty: userID, ValueListProperty: 'userID' },
      { $Type: 'Common.ValueListParameterDisplayOnly', ValueListProperty: 'userName' },
      { $Type: 'Common.ValueListParameterConstant', ValueListProperty: 'delFlag', Constant: false }
    ]
  };
  courseID @title: '科目' @Common.ValueList: {
    Label: '科目', CollectionPath: 'Courses', SearchSupported: false,
    Parameters: [
      { $Type: 'Common.ValueListParameterInOut', LocalDataProperty: courseID, ValueListProperty: 'courseID' },
      { $Type: 'Common.ValueListParameterDisplayOnly', ValueListProperty: 'courseName' },
      { $Type: 'Common.ValueListParameterConstant', ValueListProperty: 'delFlag', Constant: false }
    ]
  };
  categoryID @title: '分類' @Common.ValueList: {
    Label: '分類', CollectionPath: 'Categories', SearchSupported: false,
    Parameters: [
      { $Type: 'Common.ValueListParameterIn', LocalDataProperty: courseID, ValueListProperty: 'courseID' },
      { $Type: 'Common.ValueListParameterInOut', LocalDataProperty: categoryID, ValueListProperty: 'categoryID' },
      { $Type: 'Common.ValueListParameterDisplayOnly', ValueListProperty: 'courseID' },
      { $Type: 'Common.ValueListParameterDisplayOnly', ValueListProperty: 'categoryName' },
      { $Type: 'Common.ValueListParameterConstant', ValueListProperty: 'delFlag', Constant: false }
    ]
  };
  categoryID2 @title: '分類2' @Common.ValueList: {
    Label: '分類2', CollectionPath: 'Categories2', SearchSupported: false,
    Parameters: [
      { $Type: 'Common.ValueListParameterInOut', LocalDataProperty: categoryID2, ValueListProperty: 'categoryID2' },
      { $Type: 'Common.ValueListParameterDisplayOnly', ValueListProperty: 'categoryName' },
      { $Type: 'Common.ValueListParameterConstant', ValueListProperty: 'delFlag', Constant: false }
    ]
  };
  status @title: 'ステータス' @Common.ValueList: {
    Label: 'ステータス', CollectionPath: 'Statuses', SearchSupported: false,
    Parameters: [
      { $Type: 'Common.ValueListParameterInOut', LocalDataProperty: status, ValueListProperty: 'statusID' },
      { $Type: 'Common.ValueListParameterDisplayOnly', ValueListProperty: 'statusName' },
      { $Type: 'Common.ValueListParameterConstant', ValueListProperty: 'delFlag', Constant: false }
    ]
  };
  commTxt @title: '説明';
  reviewCnt @title: '復習回数';
  createDate @title: '登録日付';
  lastStudy @title: '最後復習';
  studyHistory @title: '復習履歴';
  reviewRound @title: '復習回目';
  reviewStartDate @title: '復習開始日';
  reviewStandardDate @title: '復習標準日';
  problemPath @title: '問題画像パス';
  answerPath @title: '回答画像パス';
  problemImageUrl @title: '問題写真' @UI.IsImageURL;
  answerImageUrl @title: '回答写真' @UI.IsImageURL;
};
