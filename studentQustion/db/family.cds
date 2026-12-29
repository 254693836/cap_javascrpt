namespace family;

entity Users {
  key userID : String(10);
  userName : String(100) not null;
  passwordHash : String(256);
  userType : String(20) not null;
  userGroup : String(20) not null;
  studentUserID : String(1);
  delFlag : Boolean not null default false;
}
entity Tiles {
  key tileID : Integer;
  key userID : String(10);
  sortid : Integer not null;
  tileName : String(100) not null;
  visible : String(1);
}
entity Tasks {
  key taskID : Integer;
  userID : String(10) not null;
  taskName : String(200) not null;
  photoPath : String(500);
  sortid : Integer not null default 0;
  taskType : String(20) not null;
  cycleType : String(10);
  cycleValue : String(10);
  comment : String(2000);
  fromdate : Date;
  startTime : Time;
  todate : Date;
  endTime : Time;
  completedDate : Date;
  status : String(20);
  visible : String(1);
}
entity TaskSequence {
  key sequenceID : Integer;
  lastNumber : Integer not null;
}
entity FixedTaskHistory {
  key taskID : Integer;
  key changeDate : Date;
  status : String(20) not null;
}
entity TaskTypes {
  key code : String(20);
  name : String(100) not null;
  sortid : Integer not null;
  beforeDays : Integer not null default 0;
  afterDays : Integer not null default 0;
}
entity TaskStatuses {
  key code : String(20);
  name : String(100) not null;
  sortid : Integer not null;
}
entity TaskCycles {
  key code : String(10);
  name : String(100) not null;
  sortid : Integer not null;
}
entity Links {
  key linkID : Integer;
  key userID : String(10);
  linkName : String(200) not null;
  sortid : Integer not null default 0;
  displayLevel : String(10) not null;
  linkType : String(10) not null;
  linkTarget : String(1000) not null;
  visible : String(1);
  taskID : Integer;
}
