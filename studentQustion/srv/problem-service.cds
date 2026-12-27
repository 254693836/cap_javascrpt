using { student as db } from '../db/student';
@path: '/odata/v4/student'
service ProblemService {
  @readonly entity Users as projection on db.User where delFlag = false;
  @readonly entity Courses as projection on db.course where delFlag = false;
  @readonly entity Categories as projection on db.category { key courseID, key categoryID, categoryName, defalut, delFlag } where delFlag = false;
  @readonly entity Categories2 as projection on db.category2 where delFlag = false;
  @readonly entity Statuses as projection on db.status where delFlag = false;
  @readonly entity Problems as projection on db.problemLst {
    key problemID, userID, courseID, categoryID, categoryID2, commTxt, reviewCnt, status, createDate, lastStudy, studyHistory, reviewRound, reviewStartDate, reviewStandardDate,
    courseRef.courseName as courseName,
    categoryRef.categoryName as categoryName,
    statusRef.statusName as statusName,
    case when answerPath is null then false else true end as hasAnswer : Boolean
  };
  type UpdateResult { success: Boolean; reviewCompleted: Boolean; }
  action updateProblem(problemID: String(36), userID: String(1), courseID: String(10), categoryID: String(10), categoryID2: String(10), commTxt: LargeString, status: String(10)) returns UpdateResult;
  action updateProblemDetails(problemID: String(36), userID: String(1), courseID: String(10), categoryID: String(10), categoryID2: String(10), commTxt: LargeString) returns Boolean;
}
