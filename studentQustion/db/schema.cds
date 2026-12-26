namespace student;
entity User {
  key userID : String(1);
  userName : String(100) not null;
  defalut : String(1);
  delFlag : Boolean not null default false;
}
entity status {
  key statusID : String(10);
  statusName : String(50) not null;
  defalut : String(1);
  delFlag : Boolean not null default false;
}
entity course {
  key courseID : String(10);
  courseName : String(50) not null;
  defalut : String(1);
  delFlag : Boolean not null default false;
}
entity category {
  key courseID : String(10);
  key categoryID : String(10);
  categoryName : String(100) not null;
  defalut : String(1);
  delFlag : Boolean not null default false;
  courseRef : Association to course on courseRef.courseID = courseID;
}
entity category2 {
  key categoryID2 : String(10);
  categoryName : String(100) not null;
  defalut : String(1);
  delFlag : Boolean not null default false;
}
entity problemLst {
  key problemID : String(36);
  userID : String(1);
  courseID : String(10) not null;
  categoryID : String(10) not null;
  categoryID2 : String(10);
  commTxt : LargeString;
  problemPath : String(500) not null;
  answerPath : String(500);
  reviewCnt : Integer not null default 0;
  createDate : Date;
  lastStudy : Date;
  studyHistory : LargeString default '-';
  reviewRound : Integer;
  reviewStartDate : Date;
  reviewStandardDate : Date;
  status : String(10) not null default '01';
  courseRef : Association to course on courseRef.courseID = courseID;
  categoryRef : Association to category on categoryRef.courseID = courseID and categoryRef.categoryID = categoryID;
  category2Ref : Association to category2 on category2Ref.categoryID2 = categoryID2;
  statusRef : Association to status on statusRef.statusID = status;
  userRef : Association to User on userRef.userID = userID;
}
entity reviewRule {
  key courseID : String(10);
  key reviewRound : Integer;
  startDays : Integer not null;
  standardDays : Integer not null;
}
entity reviewHistory {
  key problemID : String(36);
  key detailNo : String(3);
  reviewDate : Date not null;
  reviewTime : Time not null;
  status : String(10) not null;
}
entity reviewHistorySequence {
  key problemID : String(36);
  lastNumber : Integer not null;
}
